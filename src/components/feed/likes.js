// likes on moments: a moment is liked as a whole, not photo by photo (and the archive has none). the browser
// remembers which moments it liked (localStorage), so liking twice from the same browser isn't possible, but a fresh
// browser (or a private window, or cleared site data) can like again.
// counts come from the feed api and are kept here, so a moment shows its new count when it's opened again.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import PulseHeart from "../react-bits/PulseHeart.jsx";

const STORE = "feed-liked";
const counts = new Map(); // moment id -> like count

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
export function seedCounts(moments) {
  moments.forEach((m) => m && m.id && !counts.has(m.id) && counts.set(m.id, m.likes || 0));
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
  if (!api) return countOf(key); // demo moments: remembered by this browser only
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

// the heart sits in the moment's date line, so it takes the text colour around it (light or dark mode, or the
// light text over a blurred cover): a faint pill of that colour, red once liked
const HEART = {
  pillColor: "color-mix(in srgb, currentColor 9%, transparent)",
  textColor: "currentColor",
  idleColor: "currentColor",
  likedColor: "#ff4d6d",
};

// the like(moment, host) hook that feed.js calls when it shows a moment: draws a PulseHeart in the host
export function mountLike(moment, host, size = 18) {
  const root = createRoot(host);
  root.render(
    createElement(PulseHeart, {
      ...HEART,
      key: moment.id,
      size,
      corner: 999,
      defaultLiked: isLiked(moment.id),
      count: countOf(moment.id),
      label: "like this moment",
      onChange: (liked) => setLiked(moment.id, liked),
    })
  );
  // unmount after the current render, never during one
  return () => setTimeout(() => root.unmount(), 0);
}
