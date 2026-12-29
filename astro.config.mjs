// the site is plain static pages: Astro only assembles them from shared pieces (src/layouts, src/components).
// everything in public/ (styles, scripts, images, fonts, the cv) is copied to the site untouched.
// React is only for interactive pieces (React Bits); a page loads it only if it uses one.
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

export default defineConfig({
  integrations: [react()],
  site: "https://antoshkah.github.io",
  base: "/", // the site lives at the domain root, so /stats/ (a separate repo) stays where it is
  trailingSlash: "always", // pages are /about/, /feed/… exactly as before
  build: { format: "directory" }, // each page is <name>/index.html
  compressHTML: false, // keep the html as written
  devToolbar: { enabled: false },
  // pages that are gone forward to where their content is now (about's two parts), or to /main/ (the apps page,
  // and #stats, which it used to list)
  redirects: {
    "/about/website/": "/about/",
    "/about/contacts/": "/about/",
    "/app/": "/main/",
    "/app/stats/": "/main/",
  },
});
