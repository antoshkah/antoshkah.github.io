// likes on the photos in moments (the archive has none). the browser remembers which photos it liked (localStorage), so liking twice from the same
// browser isn't possible, but a fresh browser (or a private window, or cleared site data) can like again.
// counts come from the feed api and are kept here, so a photo shows its new count when it's opened again.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import PulseHeart from "../react-bits/PulseHeart.jsx";

const STORE = "feed-liked";
const counts = new Map(); // photo key -> like count

let api = ""; // empty: demo mode, likes stay in this browser

function readLiked() {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORE) || "[]"));
  } catch {
    return new Set();
  }
}

function writeLiked(set) {
  try {
    localStorage.setItem(STORE, JSON.stringify([...set]));
  } catch {} // private mode with no storage: likes just aren't remembered
}

export function setLikesApi(url) {
  api = url || "";
}

// the counts the feed came with
export function seedCounts(items) {
  items.forEach((item) => item && item.key && !counts.has(item.key) && counts.set(item.key, item.likes || 0));
}

export const isLiked = (key) => readLiked().has(key);
export const countOf = (key) => counts.get(key) || 0;

export async function setLiked(key, liked) {
  const set = readLiked();
  if (set.has(key) === liked) return countOf(key);
  if (liked) set.add(key);
  else set.delete(key);
  writeLiked(set);
  counts.set(key, Math.max(0, countOf(key) + (liked ? 1 : -1)));
  if (!api || key.startsWith("demo-")) return countOf(key);
  try {
    const res = await fetch(api + "/like/" + encodeURIComponent(key), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ liked }),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.likes === "number") counts.set(key, data.likes);
    }
  } catch (e) {
    console.warn("couldn't save the like", e); // it still shows here; the count catches up on the next visit
  }
  return countOf(key);
}

// colours that sit on photos in both themes: a dark glassy pill, the site's cream for the count
const HEART = {
  pillColor: "rgba(20, 20, 20, 0.55)",
  textColor: "#e8e3db",
  idleColor: "#e8e3db",
  likedColor: "#ff4d6d",
};

// the like(item, host) hook that feed.js calls for every photo it shows: draws a PulseHeart in the host
export function mountLike(item, host, size = 18) {
  const root = createRoot(host);
  root.render(
    createElement(PulseHeart, {
      ...HEART,
      key: item.key,
      size,
      corner: 999,
      defaultLiked: isLiked(item.key),
      count: countOf(item.key),
      label: "like this photo",
      onChange: (liked) => setLiked(item.key, liked),
    })
  );
  // unmount after the current render, never during one
  return () => setTimeout(() => root.unmount(), 0);
}
