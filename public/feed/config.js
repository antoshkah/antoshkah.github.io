// feed settings, shared by the feed page (/feed) and the admin page (/post)
window.FEED_CONFIG = {
  // the Cloudflare Worker's address, e.g. "https://feed-api.yourname.workers.dev" (no trailing slash).
  // leave it empty to show demo posts instead
  api: "https://feed-api.antonioplr.workers.dev",
  profile: {
    name: "apalmeirim",
    bio: "life, filmed and photographed.",
    avatar: "../images/favicon.png",
  },
};
