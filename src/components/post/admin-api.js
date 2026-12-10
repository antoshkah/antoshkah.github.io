// talking to the feed api from the admin page. the api address and the admin token live in this browser's
// localStorage only (put in at the coin, the page's sign in).
import { extOf } from "./media.js";

const LS_API = "feed-admin-api";
const LS_TOKEN = "feed-admin-token";

const trimApi = (s) => (s || "").trim().replace(/\/+$/, "");

export function loadConnection() {
  const cfg = window.FEED_CONFIG || {};
  return { api: trimApi(localStorage.getItem(LS_API) || cfg.api), token: localStorage.getItem(LS_TOKEN) || "" };
}

export function saveConnection({ api, token }) {
  localStorage.setItem(LS_API, trimApi(api));
  localStorage.setItem(LS_TOKEN, (token || "").trim());
}

// signing out: the token goes, the api's address stays for next time
export function forgetToken() {
  localStorage.removeItem(LS_TOKEN);
}

export async function request(conn, method, path, body) {
  const res = await fetch(conn.api + path, {
    method,
    headers: Object.assign({ authorization: "Bearer " + conn.token }, body ? { "content-type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "error " + res.status);
  return data;
}

export async function getFeed(conn) {
  const res = await fetch(conn.api + "/feed", { cache: "no-store" });
  if (!res.ok) throw new Error("error " + res.status);
  return res.json();
}

// a monologue entry with its text, fresh (not the copy the browser may have kept for the feed)
export async function getEntry(conn, id) {
  const res = await fetch(conn.api + "/monologue/entries/" + encodeURIComponent(id), { cache: "no-store" });
  if (!res.ok) throw new Error("error " + res.status);
  return res.json();
}

// a new, never reused file name stem: time + random
export function newKey() {
  const rand = crypto.getRandomValues(new Uint8Array(6));
  return Date.now().toString(36) + "-" + [...rand].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// one file up, with upload progress (fetch can't report it)
export function put(conn, key, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", conn.api + "/m/" + key);
    x.setRequestHeader("authorization", "Bearer " + conn.token);
    x.setRequestHeader("content-type", contentType);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded);
    x.onload = () => {
      if (x.status < 300) return resolve();
      let msg = "upload failed (" + x.status + ")";
      try {
        msg = JSON.parse(x.responseText).error || msg;
      } catch {}
      reject(new Error(msg));
    };
    x.onerror = () => reject(new Error("network error during upload"));
    x.send(blob);
  });
}

// the files a prepared photo or video needs uploaded, and the entry the api stores for it
export function plan(m) {
  const base = newKey();
  const entry = { kind: m.kind, w: m.w, h: m.h };
  const files = []; // [key, blob, content type]
  if (m.kind === "image") {
    entry.key = base + "." + extOf(m.full);
    entry.thumb = base + "-t." + extOf(m.thumb);
    files.push([entry.key, m.full, m.full.type], [entry.thumb, m.thumb, m.thumb.type]);
  } else {
    entry.key = base + "." + m.ext;
    entry.duration = m.duration;
    files.push([entry.key, m.full, m.contentType]);
    if (m.poster) {
      entry.poster = base + "-p." + extOf(m.poster);
      files.push([entry.poster, m.poster, m.poster.type]);
    }
  }
  return { entry, files };
}

// uploads every file in order. onProgress(text, 0..1)
export async function uploadAll(conn, files, onProgress) {
  const total = files.reduce((n, f) => n + f[1].size, 0) || 1;
  let done = 0;
  for (let k = 0; k < files.length; k++) {
    const [key, blob, type] = files[k];
    await put(conn, key, blob, type, (loaded) => onProgress(`uploading ${k + 1} / ${files.length}`, (done + loaded) / total));
    done += blob.size;
  }
}
