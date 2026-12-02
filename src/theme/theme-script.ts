// Two states shown, three stored: nothing (follow the system), "light" or
// "dark" (an override). Storing a value that matches the system would pin it
// forever, so an override is only kept while it differs from the system.
// After https://lea.verou.me/blog/2026/dark-mode-toggles/
//
// This module imports nothing, so vite.config.ts can read it to inline the
// script into index.html.
export const THEME_STORAGE_KEY = "theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

// Runs inline in <head> before first paint so the page never flashes. The
// class it sets is the page's own: Effect UI never touches a class on <html>
// that no component's head contributed.
export const THEME_SCRIPT = `(function(){try{var s=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});var d=s?s==="dark":matchMedia(${JSON.stringify(DARK_QUERY)}).matches;document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;
