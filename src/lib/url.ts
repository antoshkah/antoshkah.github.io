// a path on this site, from its root: url("style.css") -> "/style.css" (follows `base` in astro.config.mjs)
export function url(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/?$/, "/");
  return base + path.replace(/^\//, "");
}
