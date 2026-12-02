// A D1 database over bun:sqlite, with the repo's migrations applied: enough
// of D1's API for @effect/sql-d1 and the media route. D1 answers with
// promises; bun:sqlite answers at once, so these methods are async without
// awaiting anything.
/* oxlint-disable require-await */
import { Database } from "bun:sqlite";
import type { SQLQueryBindings } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import * as Arr from "effect/Array";
import * as Order from "effect/Order";

const MIGRATIONS = path.join(import.meta.dir, "../../src/db/migrations");

type Params = SQLQueryBindings[];

type Row = Record<string, SQLQueryBindings>;

class SqliteStatement {
	readonly #db: Database;
	readonly #sql: string;
	readonly #params: Params;

	constructor(db: Database, sql: string, params: Params = []) {
		this.#db = db;
		this.#sql = sql;
		this.#params = params;
	}

	bind(...params: Params) {
		return new SqliteStatement(this.#db, this.#sql, params);
	}

	rows() {
		return this.#db.query<Row, Params>(this.#sql).all(...this.#params);
	}

	async all() {
		return { results: this.rows(), success: true, meta: {} };
	}

	async raw() {
		return this.#db.query<Row, Params>(this.#sql).values(...this.#params);
	}

	async first(column?: string) {
		const row = this.#db.query<Row, Params>(this.#sql).get(...this.#params);

		if (row === null || column === undefined) {
			return row;
		}

		return row[column] ?? null;
	}

	async run() {
		const { changes, lastInsertRowid } = this.#db
			.query<Row, Params>(this.#sql)
			.run(...this.#params);

		return {
			results: [],
			success: true,
			meta: { changes, last_row_id: Number(lastInsertRowid) },
		};
	}
}

export class SqliteD1 {
	readonly sqlite = new Database(":memory:");

	constructor() {
		const folders = Arr.sort(readdirSync(MIGRATIONS), Order.String);

		for (const folder of folders) {
			const sql = readFileSync(
				path.join(MIGRATIONS, folder, "migration.sql"),
				"utf-8"
			);

			this.sqlite.run(sql.replaceAll("--> statement-breakpoint", "\n"));
		}
	}

	prepare(sql: string) {
		return new SqliteStatement(this.sqlite, sql);
	}

	// All or nothing, as D1 runs a batch.
	async batch(statements: readonly SqliteStatement[]) {
		const runAll = this.sqlite.transaction(() =>
			statements.map((statement) => ({
				results: statement.rows(),
				success: true,
				meta: {},
			}))
		);

		return runAll();
	}
}
