// small hooks shared by the feed (/feed) and the admin page (/post)
import { useEffect, useState } from "react";

// "light" or "dark": the site's theme (script.js puts theme-dark on <body> and says when it changes)
export function useSiteTheme() {
  const read = () => (document.body.classList.contains("theme-dark") ? "dark" : "light");
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const on = () => setTheme(read());
    window.addEventListener("site-theme-change", on);
    return () => window.removeEventListener("site-theme-change", on);
  }, []);
  return theme;
}

// true while the media query matches, e.g. useMedia("(max-width: 520px)")
export function useMedia(query) {
  const [match, setMatch] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}
