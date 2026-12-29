// feed api: a Cloudflare Worker that stores media in R2 and moments in D1.
//
// bindings (set in the dashboard):
//   MEDIA            R2 bucket
//   DB               D1 database (run schema.sql once)
//   ADMIN_TOKEN      secret: the password the /post page sends
//   ALLOWED_ORIGINS  variable: comma separated sites allowed to call the api, e.g. "https://apalmeirim.github.io"
//
// public:   GET    /feed            { moments, archive, stereo, monologue }   every moment carries its like count;
//                                   stereo is { albums: [ { id, title, artist, year, cover, bg, spotify, apple, score,
//                                   tracks: [ { n, disc, name, ms, score } ], date } ] }, the last reviewed
//                                   first: scores are 0 to 10 in halves, or null (not scored yet); bg is the colour
//                                   Spotify's player paints behind the album ("" without a Spotify link), cover the
//                                   address of its artwork (Apple's, else Spotify's). stereo also has days: [ { date,
//                                   spotify } ], the songs of the day (a Spotify song link each) from two days ago on,
//                                   and set: { youtube }, a full length set ("" when there's none);
//                                   monologue is { folders: [ { id, name, parent, entries: [ { id, title,
//                                   description, created_at, updated_at } ] } ] }, without the entries' text (see
//                                   below). the folders are a flat list: parent is the folder it's in, or null
//           GET    /m/<key>         a media file (supports Range, so videos can seek)
//           POST   /like/<id>       { liked: true | false } adds or takes back one like on a moment → { likes }
//           GET    /monologue/entries/<id>   one monologue entry with its text: { id, folder, title, description,
//                                   body, created_at, updated_at }
//           POST   /stereo/recommendations   { album }   an album recommended, anonymously, in the box under
//                                   stereo's albums (what it is, in the sender's words). a few an hour from one
//                                   sender, and only so many waiting at once
// admin:    GET    /me              checks the token
//           PUT    /m/<key>         upload one file (body = the file)
//           POST   /moments         { title, description, location, backdrop, date, media: [ { kind, key, thumb?, poster?, w, h, duration? } ] }
//                                   (the first media item is the cover; backdrop: true = blurred cover behind its page)
//           PATCH  /moments/<id>    any of { title, description, location, backdrop, date, media }
//                                   (media: the full new list, cover first. a photo it already had can be just
//                                   { key }; files it no longer has are deleted)
//           DELETE /moments/<id>    removes the moment and its files
//           POST   /archive         { key, thumb, w, h }   one square photo for the archive (w must equal h)
//           DELETE /archive/<id>    removes an archive photo and its files
//           GET    /stereo/lookup?apple=&spotify=   { title, artist, year, cover, bg, tracks, apple, spotify }   what
//                                   an album's links say about it (Apple first, then Spotify), before it's saved
//           POST   /stereo/albums   { apple, spotify, title, artist, year, cover, bg, tracks, score, date }
//                                   a reviewed album (one link at least; what's missing is read from the links)
//           PATCH  /stereo/albums/<id>   any of those fields
//           DELETE /stereo/albums/<id>   removes one album
//           PUT    /stereo/days/<YYYY-MM-DD>   { spotify }   that day's song (a Spotify song link)
//           DELETE /stereo/days/<YYYY-MM-DD>   that day has no song
//           PUT    /stereo/set      { youtube }   the full length set (a YouTube link), or "" for none
//           GET    /stereo/recommendations   { recommendations: [ { id, album, created_at } ] }, the newest first
//           DELETE /stereo/recommendations/<id>   removes one recommendation
//           POST   /monologue/folders        { name, parent? }   a new folder, at the top or inside another
//           PATCH  /monologue/folders/<id>   any of { name, parent } (parent moves it: a folder id, or null for the
//                                   top; never into itself or one of its own subfolders)
//           DELETE /monologue/folders/<id>   removes the folder, its subfolders, and every entry in them
//           POST   /monologue/entries        { folder, title, description, body }   a new entry in a folder
//           PATCH  /monologue/entries/<id>   any of { folder, title, description, body } (folder moves it)
//           DELETE /monologue/entries/<id>   removes one entry

const MAX_MEDIA = 9; // the cover + 8 more
const MAX_ARCHIVE = 100;
const MAX_ALBUMS = 1000; // stereo's reviewed albums
const MAX_TRACKS = 200; // songs on one album
const MAX_DAYS = 400; // songs of the day the feed sends: the last two days' and every one set ahead
const MAX_RECOMMENDATIONS = 500; // albums recommended to stereo and not yet removed on /post
const RECOMMEND_PER_HOUR = 5; // recommendations from one sender in an hour
const MAX_FOLDERS = 200; // monologue's folders
const MAX_ENTRIES = 5000; // monologue's entries, all folders together (/feed lists them all, without their text)
const MAX_BODY = 100000; // an entry's text, in characters: a long essay
const KEY_RE = /^[a-z0-9]+-[a-f0-9]{12}(-[tp])?\.(webp|jpg|mp4|webm)$/;
const MAIN_KEY_RE = /^[a-z0-9]+-[a-f0-9]{12}\.(webp|jpg|mp4|webm)$/; // a full file, not a thumbnail or poster
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/; // a moment's id (crypto.randomUUID)
const TYPES = { webp: "image/webp", jpg: "image/jpeg", mp4: "video/mp4", webm: "video/webm" };

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let res;
    try {
      res = await route(request, env);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      res = json({ error: e instanceof HttpError ? e.message : "server error" }, status);
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  const [, section, rawId, rawSub] = path.split("/");
  const id = rawId ? decodeURIComponent(rawId) : "";
  const sub = rawSub ? decodeURIComponent(rawSub) : ""; // /monologue/<kind>/<id>, /stereo/albums/<id>

  if (method === "GET" && path === "/feed") return getFeed(env, url.origin);
  if ((method === "GET" || method === "HEAD") && section === "m" && id) return getMedia(request, env, id);
  if (method === "POST" && section === "like" && id) return like(request, env, id);
  if (method === "GET" && section === "monologue" && id === "entries" && sub) return getEntry(env, sub);
  if (method === "POST" && section === "stereo" && id === "recommendations" && !sub) return recommend(request, env);

  // everything below needs the admin token
  await requireAdmin(request, env);

  if (method === "GET" && path === "/me") return json({ ok: true });
  if (method === "PUT" && section === "m" && id) return putMedia(request, env, id);
  if (section === "moments") {
    if (method === "POST" && !id) return createMoment(request, env);
    if (method === "PATCH" && id) return updateMoment(request, env, id);
    if (method === "DELETE" && id) return deleteMoment(env, id);
  }
  if (section === "archive") {
    if (method === "POST" && !id) return addArchive(request, env);
    if (method === "DELETE" && id) return deleteArchive(env, id);
  }
  if (section === "stereo") return stereoAdmin(request, env, url, method, id, sub);
  if (section === "monologue") return needsTables(env, () => monologueAdmin(request, env, method, id, sub));
  throw new HttpError(404, "not found");
}

// ---------- auth + cors ----------
async function requireAdmin(request, env) {
  if (!env.ADMIN_TOKEN) throw new HttpError(500, "ADMIN_TOKEN secret isn't set");
  const got = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const enc = new TextEncoder();
  // compare hashes so the check takes the same time whatever was sent
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(got)),
    crypto.subtle.digest("SHA-256", enc.encode(env.ADMIN_TOKEN)),
  ]);
  if (!crypto.subtle.timingSafeEqual(a, b)) throw new HttpError(401, "wrong token");
}

function corsHeaders(request, env) {
  const origin = request.headers.get("origin");
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const local = origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const headers = { Vary: "Origin" };
  if (origin && (allowed.includes(origin) || local)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, HEAD, PUT, POST, PATCH, DELETE, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "authorization, content-type, range";
    headers["Access-Control-Expose-Headers"] = "content-length, content-range, accept-ranges";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({ "content-type": "application/json; charset=utf-8" }, extra),
  });
}

async function readJson(request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") throw new HttpError(400, "expected json");
  return body;
}

const cleanText = (value, max) => String(value == null ? "" : value).trim().slice(0, max);

function cleanDate(value) {
  if (!DATE_RE.test(value || "") || isNaN(Date.parse(value))) throw new HttpError(400, "date must be YYYY-MM-DD");
  return value;
}

// the likes, archive and settings tables were added later: if schema.sql hasn't been run again yet, carry on
// without them
async function allOrNothing(stmt) {
  try {
    return (await stmt.all()).results;
  } catch (e) {
    console.warn("query failed (run schema.sql again?)", e.message);
    return [];
  }
}

// ---------- moments ----------
async function getFeed(env, base) {
  await withParentColumn(env).catch((e) => console.warn("couldn't add monologue's parent column", e.message));
  await withAlbumsTable(env).catch((e) => console.warn("couldn't make stereo's albums table", e.message));
  await withDaysTable(env).catch((e) => console.warn("couldn't make stereo's days table", e.message));
  const [{ results }, likeRows, archiveRows, albumRows, dayRows, setRows, folderRows, entryRows] = await Promise.all([
    env.DB.prepare("SELECT * FROM moments ORDER BY date DESC, created_at DESC LIMIT 2000").all(),
    allOrNothing(env.DB.prepare("SELECT key, count FROM likes WHERE count > 0")),
    allOrNothing(env.DB.prepare("SELECT * FROM archive ORDER BY created_at DESC LIMIT ?").bind(MAX_ARCHIVE)),
    allOrNothing(
      env.DB.prepare("SELECT * FROM stereo_albums ORDER BY date DESC, created_at DESC LIMIT ?").bind(MAX_ALBUMS)
    ),
    // from two days back (UTC), so it's still "today" somewhere behind UTC
    allOrNothing(
      env.DB.prepare("SELECT date, spotify FROM stereo_days WHERE date >= ? ORDER BY date LIMIT ?").bind(
        utcDay(-2),
        MAX_DAYS
      )
    ),
    allOrNothing(env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(SET_KEY)),
    allOrNothing(
      env.DB.prepare("SELECT id, name, parent FROM monologue_folders ORDER BY created_at ASC LIMIT ?").bind(MAX_FOLDERS)
    ),
    allOrNothing(
      env.DB.prepare(
        "SELECT id, folder, title, description, created_at, updated_at FROM monologue_entries ORDER BY created_at DESC LIMIT ?"
      ).bind(MAX_ENTRIES)
    ),
  ]);
  const likes = {};
  likeRows.forEach((r) => (likes[r.key] = r.count));
  const file = (key) => (key ? base + "/m/" + key : undefined);
  return json(
    {
      moments: results.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        location: r.location,
        backdrop: !!r.backdrop,
        date: r.date,
        created_at: r.created_at,
        likes: likes[r.id] || 0,
        media: JSON.parse(r.media).map((x) => ({
          kind: x.kind,
          key: x.key,
          src: file(x.key),
          thumb: file(x.thumb),
          poster: file(x.poster),
          w: x.w,
          h: x.h,
          duration: x.duration,
        })),
      })),
      archive: archiveRows.map((r) => ({
        id: r.id,
        key: r.key,
        src: file(r.key),
        thumb: file(r.thumb),
        w: r.w,
        h: r.h,
        created_at: r.created_at,
      })),
      stereo: { albums: albumsOut(albumRows), days: dayRows, set: setOut(setRows) },
      monologue: { folders: foldersWithEntries(folderRows, entryRows) },
    },
    200,
    { "cache-control": "public, max-age=30" } // new moments show up within half a minute
  );
}

// ---------- likes ----------
// a moment is liked as a whole (not photo by photo, and the archive can't be liked). the likes table is keyed by
// the moment's id. anyone can like: the browser remembers what it liked, so a fresh browser (or private window) can
// like again. the count never goes below 0
async function like(request, env, id) {
  if (!ID_RE.test(id)) throw new HttpError(400, "bad moment id");
  const body = await readJson(request);
  if (typeof body.liked !== "boolean") throw new HttpError(400, "expected { liked: true | false }");
  const moment = await env.DB.prepare("SELECT 1 FROM moments WHERE id = ?").bind(id).first();
  if (!moment) throw new HttpError(404, "no such moment");
  const delta = body.liked ? 1 : -1;
  const row = await env.DB.prepare(
    "INSERT INTO likes (key, count) VALUES (?, max(0, ?)) ON CONFLICT(key) DO UPDATE SET count = max(0, count + ?) RETURNING count"
  )
    .bind(id, delta, delta)
    .first();
  return json({ likes: row ? row.count : 0 });
}

async function forgetLikes(env, keys) {
  if (!keys.length) return;
  try {
    await env.DB.prepare(`DELETE FROM likes WHERE key IN (${keys.map(() => "?").join(", ")})`).bind(...keys).run();
  } catch {} // no likes table yet: nothing to forget
}

// a moment's media list, checked: a cover and up to MAX_MEDIA - 1 more. `had` is what the moment already has (by
// key), when editing: those can be sent as just { key } and keep what's stored for them. anything new must have
// been uploaded first
async function cleanMedia(env, list, had = new Map()) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_MEDIA) {
    throw new HttpError(400, `a cover and up to ${MAX_MEDIA - 1} more`);
  }
  const media = [];
  const seen = new Set();
  for (const x of list) {
    if (!x || !x.key) throw new HttpError(400, "missing media key");
    if (seen.has(x.key)) throw new HttpError(400, "the same file twice");
    seen.add(x.key);
    if (had.has(x.key)) {
      media.push(had.get(x.key));
      continue;
    }
    if (x.kind !== "image" && x.kind !== "video") throw new HttpError(400, "bad media kind");
    for (const k of ["key", "thumb", "poster"]) {
      if (x[k] == null) continue;
      if (!KEY_RE.test(x[k])) throw new HttpError(400, "bad media key");
      if (!(await env.MEDIA.head(x[k]))) throw new HttpError(400, "file not uploaded: " + x[k]);
    }
    media.push({
      kind: x.kind,
      key: x.key,
      thumb: x.thumb || undefined,
      poster: x.poster || undefined,
      w: Number(x.w) || undefined,
      h: Number(x.h) || undefined,
      duration: Number(x.duration) || undefined,
    });
  }
  return media;
}

const filesOf = (media) => media.flatMap((x) => [x.key, x.thumb, x.poster]).filter(Boolean);

async function createMoment(request, env) {
  const body = await readJson(request);
  const title = cleanText(body.title, 120);
  if (!title) throw new HttpError(400, "a moment needs a title");
  const media = await cleanMedia(env, body.media);
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO moments (id, title, description, location, backdrop, date, created_at, media) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(
      id,
      title,
      cleanText(body.description, 2200),
      cleanText(body.location, 80),
      body.backdrop ? 1 : 0,
      cleanDate(body.date),
      Date.now(),
      JSON.stringify(media)
    )
    .run();
  return json({ id }, 201);
}

async function updateMoment(request, env, id) {
  const body = await readJson(request);
  const row = await env.DB.prepare("SELECT media FROM moments WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "no such moment");
  const before = JSON.parse(row.media);
  let dropped = []; // files the moment no longer uses, deleted once the change is saved
  const sets = [];
  const values = [];
  const set = (column, value) => {
    sets.push(column + " = ?");
    values.push(value);
  };
  if ("title" in body) {
    const title = cleanText(body.title, 120);
    if (!title) throw new HttpError(400, "a moment needs a title");
    set("title", title);
  }
  if ("description" in body) set("description", cleanText(body.description, 2200));
  if ("location" in body) set("location", cleanText(body.location, 80));
  if ("backdrop" in body) set("backdrop", body.backdrop ? 1 : 0);
  if ("date" in body) set("date", cleanDate(body.date));
  if ("media" in body) {
    const media = await cleanMedia(env, body.media, new Map(before.map((x) => [x.key, x])));
    const keep = new Set(filesOf(media));
    dropped = filesOf(before).filter((k) => !keep.has(k));
    set("media", JSON.stringify(media));
  }
  if (sets.length) await env.DB.prepare(`UPDATE moments SET ${sets.join(", ")} WHERE id = ?`).bind(...values, id).run();
  if (dropped.length) await env.MEDIA.delete(dropped);
  return json({ ok: true });
}

async function deleteMoment(env, id) {
  const row = await env.DB.prepare("SELECT media FROM moments WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "no such moment");
  const keys = filesOf(JSON.parse(row.media));
  if (keys.length) await env.MEDIA.delete(keys);
  await env.DB.prepare("DELETE FROM moments WHERE id = ?").bind(id).run();
  await forgetLikes(env, [id, ...keys]); // its likes (and any left from when photos were liked one by one)
  return json({ ok: true });
}

// ---------- archive: a loose album of square photos ----------
async function addArchive(request, env) {
  const body = await readJson(request);
  const w = Number(body.w);
  const h = Number(body.h);
  if (!w || !h || w !== h) throw new HttpError(400, "archive photos must be square");
  if (!MAIN_KEY_RE.test(body.key || "") || !/\.(webp|jpg)$/.test(body.key)) throw new HttpError(400, "bad photo key");
  if (!KEY_RE.test(body.thumb || "")) throw new HttpError(400, "bad thumbnail key");
  for (const k of [body.key, body.thumb]) {
    if (!(await env.MEDIA.head(k))) throw new HttpError(400, "file not uploaded: " + k);
  }
  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM archive").first();
  if (n >= MAX_ARCHIVE) throw new HttpError(400, `the archive is full (${MAX_ARCHIVE} photos): delete some first`);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO archive (id, key, thumb, w, h, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, body.key, body.thumb, w, h, Date.now())
    .run();
  return json({ id }, 201);
}

async function deleteArchive(env, id) {
  const row = await env.DB.prepare("SELECT key, thumb FROM archive WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "no such photo");
  const keys = [row.key, row.thumb].filter(Boolean);
  await env.MEDIA.delete(keys);
  await env.DB.prepare("DELETE FROM archive WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

// ---------- stereo: albums reviewed. each has its Spotify and Apple Music links, what's read from them (name,
// artist, year, cover, every song, and the colour Spotify's player paints behind it), a score out of 10 in halves
// for each song and one for the whole album, and the day it was reviewed ----------
const SPOTIFY_ALBUM_RE = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?album\/([A-Za-z0-9]{10,40})(?:[/?#]|$)/;
const APPLE_ALBUM_RE = /^https:\/\/(?:embed\.)?music\.apple\.com\/([a-z]{2})\/album\/(?:([^/?#\s]+)\/)?(\d+)(?:[/?#]|$)/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const COVER_RE = /^https:\/\/[^\s"'<>]+$/;

// an album's link, the same however it was shared (no tracking tags, no song picked inside it), or "" for none
function spotifyAlbum(value) {
  const link = cleanText(value, 400);
  if (!link) return "";
  const m = SPOTIFY_ALBUM_RE.exec(link);
  if (!m) throw new HttpError(400, "that isn't a Spotify album link: " + link);
  return "https://open.spotify.com/album/" + m[1];
}

function appleAlbum(value) {
  const link = cleanText(value, 400);
  if (!link) return "";
  const m = APPLE_ALBUM_RE.exec(link);
  if (!m) throw new HttpError(400, "that isn't an Apple Music album link: " + link);
  return `https://music.apple.com/${m[1]}/album/${m[2] ? m[2] + "/" : ""}${m[3]}`;
}

// a score: null (not scored yet), or 0 to 10 in steps of a half
function cleanScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10 || !Number.isInteger(n * 2)) {
    throw new HttpError(400, "scores go from 0 to 10, in halves");
  }
  return n;
}

// the songs, in order: { n (its number on the disc), disc, name, ms (its length), score }
function cleanTracks(value) {
  if (!Array.isArray(value)) return [];
  if (value.length > MAX_TRACKS) throw new HttpError(400, `at most ${MAX_TRACKS} songs an album`);
  const whole = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || min));
  return value
    .filter((t) => t && oneLine(t.name, 200))
    .map((t) => ({
      n: whole(t.n, 0, 999),
      disc: whole(t.disc, 1, 99),
      name: oneLine(t.name, 200),
      ms: whole(t.ms, 0, 36000000),
      score: cleanScore(t.score),
    }));
}

// an album as it's stored, from what /post sent (every field checked; what's missing is left empty)
function cleanAlbum(body) {
  const album = {
    title: oneLine(body.title, 200),
    artist: oneLine(body.artist, 200),
    year: /^\d{4}$/.test(String(body.year || "")) ? String(body.year) : "",
    cover: COVER_RE.test(cleanText(body.cover, 500)) ? cleanText(body.cover, 500) : "",
    bg: COLOR_RE.test(cleanText(body.bg, 7)) ? cleanText(body.bg, 7).toLowerCase() : "",
    spotify: spotifyAlbum(body.spotify),
    apple: appleAlbum(body.apple),
    score: cleanScore(body.score),
    tracks: cleanTracks(body.tracks),
    date: body.date ? cleanDate(body.date) : new Date().toISOString().slice(0, 10),
  };
  if (!album.spotify && !album.apple) throw new HttpError(400, "an album needs its Spotify or Apple Music link");
  if (!album.spotify) album.bg = "";
  return album;
}

// Spotify's embed page for a link (the player people see), or "" if the link isn't Spotify's or it can't be read.
// the colour, and (when Apple doesn't know the album) its details and songs, are read from it
async function spotifyPage(link) {
  const m = SPOTIFY_ALBUM_RE.exec(link || "");
  if (!m) return "";
  try {
    const res = await fetch(`https://open.spotify.com/embed/album/${m[1]}`, { cf: { cacheTtl: 3600 } });
    return res.ok ? await res.text() : "";
  } catch {
    return "";
  }
}

// the colour Spotify's player paints behind an album (picked from its cover): its embed page sets it as a css
// variable on the player, --dynamic-background-base: rgba(r, g, b, a). "" if it can't be found
function bgIn(page) {
  const c = /--dynamic-background-base:\s*rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(page);
  return c ? "#" + c.slice(1, 4).map((n) => Math.min(255, +n).toString(16).padStart(2, "0")).join("") : "";
}

// the album on Spotify's player: its embed page's data (__NEXT_DATA__) names it, who it's by, its cover and its songs.
// not an api Spotify offers (that needs a developer app), so it's only the fallback for Apple. null if it can't be read
function spotifyAlbumIn(page) {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(page || "");
  if (!m) return null;
  try {
    const e = JSON.parse(m[1]).props.pageProps.state.data.entity;
    const artists = Array.isArray(e.artists) ? e.artists.map((a) => a && a.name).filter(Boolean) : [];
    const images = (e.coverArt && e.coverArt.sources) || (e.visualIdentity && e.visualIdentity.image) || [];
    const size = (i) => Number(i.width || i.maxWidth || i.maxHeight) || 0;
    const cover = images.filter((i) => i && i.url).sort((a, b) => size(b) - size(a))[0];
    const date = (e.releaseDate && (e.releaseDate.isoString || e.releaseDate.date)) || e.release_date || "";
    return {
      title: e.name || e.title || "",
      artist: artists.join(", ") || e.subtitle || "",
      year: (/^\d{4}/.exec(String(date)) || [""])[0],
      cover: cover ? cover.url : "",
      tracks: (Array.isArray(e.trackList) ? e.trackList : [])
        .map((t, i) => ({ n: i + 1, disc: 1, name: (t && (t.title || t.name)) || "", ms: Number(t && t.duration) || 0 }))
        .filter((t) => t.name),
    };
  } catch {
    return null;
  }
}

// the album on Apple Music, from Apple's public lookup (no key): its details and every song, in order. the cover
// comes at 1000 × 1000 (Apple's artwork addresses name their size). null if Apple doesn't answer
async function appleAlbumInfo(link) {
  const m = APPLE_ALBUM_RE.exec(link || "");
  if (!m) return null;
  try {
    const query = `id=${m[3]}&entity=song&limit=200&country=${m[1]}`;
    const res = await fetch("https://itunes.apple.com/lookup?" + query, { cf: { cacheTtl: 86400 } });
    if (!res.ok) {
      console.warn("Apple's lookup answered " + res.status + " for album " + m[3]);
      return null;
    }
    const results = (await res.json()).results || [];
    const album = results.find((r) => r.wrapperType === "collection");
    if (!album) return null;
    return {
      title: album.collectionName || "",
      artist: album.artistName || "",
      year: (album.releaseDate || "").slice(0, 4),
      cover: (album.artworkUrl100 || "").replace(/\/\d+x\d+bb\.(jpg|png|webp)$/, "/1000x1000bb.jpg"),
      tracks: results
        .filter((r) => r.wrapperType === "track" && r.trackName)
        .sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0))
        .map((r) => ({ n: r.trackNumber || 0, disc: r.discNumber || 1, name: r.trackName, ms: r.trackTimeMillis || 0 })),
    };
  } catch {
    return null;
  }
}

// what the links say about an album: { title, artist, year, cover, bg, tracks } (Apple first, then Spotify for what
// Apple didn't give; the colour is always Spotify's), or null if neither could be read
async function readAlbum(apple, spotify) {
  const [fromApple, page] = await Promise.all([
    apple ? appleAlbumInfo(apple) : null,
    spotify ? spotifyPage(spotify) : "",
  ]);
  const fromSpotify = spotifyAlbumIn(page);
  const a = fromApple && fromApple.title ? fromApple : fromSpotify;
  if (!a || !a.title) return null;
  const b = (a === fromApple ? fromSpotify : null) || {};
  return {
    title: a.title,
    artist: a.artist || b.artist || "",
    year: a.year || b.year || "",
    cover: a.cover || b.cover || "",
    bg: bgIn(page),
    tracks: a.tracks.length ? a.tracks : b.tracks || [],
  };
}

// GET /stereo/lookup?apple=&spotify=: for /post, to show an album as soon as its link is in, before it's scored.
// /post sends just the Spotify link (it asks Apple itself); Apple is asked here only when its link is sent
async function lookupAlbum(url) {
  const apple = appleAlbum(url.searchParams.get("apple"));
  const spotify = spotifyAlbum(url.searchParams.get("spotify"));
  if (!apple && !spotify) throw new HttpError(400, "an Apple Music or a Spotify album link, please");
  const found = await readAlbum(apple, spotify);
  if (!found) throw new HttpError(404, "couldn't read that album from " + (apple ? "Apple Music" : "Spotify"));
  return json({ ...found, apple, spotify });
}

// what /post didn't send is read from the links: the colour, and everything else if there's no name yet. Apple is
// only asked then (/post asks Apple itself, from the browser: Apple can turn Cloudflare's servers away)
async function filledIn(album) {
  if (album.title && (album.bg || !album.spotify)) return album;
  const found = await readAlbum(album.title ? "" : album.apple, album.spotify);
  if (!found) {
    if (!album.title) throw new HttpError(400, "couldn't read that album: check its links");
    return album;
  }
  if (!album.title) {
    Object.assign(album, { title: found.title, artist: found.artist, year: found.year, cover: found.cover });
    if (!album.tracks.length) album.tracks = cleanTracks(found.tracks);
  }
  album.bg = album.spotify ? found.bg : "";
  return album;
}

// stereo was a list of genres (in the settings table) before it was albums: the albums' table is made the first
// time it's needed, so nothing has to be run by hand. once per Worker instance
let albumsTable = null;
function withAlbumsTable(env) {
  if (!albumsTable) {
    albumsTable = env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS stereo_albums (id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL DEFAULT '', " +
        "year TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT '', bg TEXT NOT NULL DEFAULT '', " +
        "spotify TEXT NOT NULL DEFAULT '', apple TEXT NOT NULL DEFAULT '', score REAL, tracks TEXT NOT NULL DEFAULT '[]', " +
        "date TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)"
    )
      .run()
      .catch((e) => {
        albumsTable = null; // try again next time
        throw e;
      });
  }
  return albumsTable;
}

// /feed's stereo: every album, the last reviewed first
function albumsOut(rows) {
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    artist: r.artist,
    year: r.year,
    cover: r.cover,
    bg: r.bg,
    spotify: r.spotify,
    apple: r.apple,
    score: r.score,
    tracks: JSON.parse(r.tracks || "[]"),
    date: r.date,
  }));
}

async function stereoAdmin(request, env, url, method, id, sub) {
  await withAlbumsTable(env);
  if (method === "GET" && id === "lookup") return lookupAlbum(url);
  if (id === "recommendations") return recommendationsAdmin(env, method, sub);
  if (id === "days") return dayAdmin(request, env, method, sub);
  if (id === "set" && method === "PUT" && !sub) return putSet(request, env);
  if (id !== "albums") throw new HttpError(404, "not found");
  if (method === "POST" && !sub) return createAlbum(request, env);
  if (!ID_RE.test(sub)) throw new HttpError(404, "no such album");
  if (method === "PATCH") return updateAlbum(request, env, sub);
  if (method === "DELETE") return deleteAlbum(env, sub);
  throw new HttpError(404, "not found");
}

const ALBUM_COLUMNS = ["title", "artist", "year", "cover", "bg", "spotify", "apple", "score", "tracks", "date"];
const albumValues = (a) => ALBUM_COLUMNS.map((c) => (c === "tracks" ? JSON.stringify(a.tracks) : a[c]));

async function createAlbum(request, env) {
  const album = await filledIn(cleanAlbum(await readJson(request)));
  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM stereo_albums").first();
  if (n >= MAX_ALBUMS) throw new HttpError(400, `stereo is full (${MAX_ALBUMS} albums): delete some first`);
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO stereo_albums (id, ${ALBUM_COLUMNS.join(", ")}, created_at, updated_at) ` +
      `VALUES (?, ${ALBUM_COLUMNS.map(() => "?").join(", ")}, ?, ?)`
  )
    .bind(id, ...albumValues(album), now, now)
    .run();
  return json({ id }, 201);
}

// any of the fields; the rest stay as they were. a new Spotify link reads its colour again
async function updateAlbum(request, env, id) {
  const row = await env.DB.prepare("SELECT * FROM stereo_albums WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "no such album");
  const body = await readJson(request);
  const was = { ...row, tracks: JSON.parse(row.tracks || "[]") };
  const next = { ...was };
  for (const c of ALBUM_COLUMNS) if (c in body) next[c] = body[c];
  if ("spotify" in body && !("bg" in body)) next.bg = "";
  const album = await filledIn(cleanAlbum(next));
  const sets = ALBUM_COLUMNS.map((c) => c + " = ?").join(", ");
  await env.DB.prepare(`UPDATE stereo_albums SET ${sets}, updated_at = ? WHERE id = ?`)
    .bind(...albumValues(album), Date.now(), id)
    .run();
  return json({ ok: true });
}

async function deleteAlbum(env, id) {
  const { meta } = await env.DB.prepare("DELETE FROM stereo_albums WHERE id = ?").bind(id).run();
  if (!meta.changes) throw new HttpError(404, "no such album");
  return json({ ok: true });
}

// ---------- stereo's recommendations: anyone on the feed can recommend an album, anonymously (a line saying what it
// is), and /post lists them until they're removed. one sender can send a few an hour: senders are
// told apart by a hash of their address (with the admin token mixed in, so it can't be worked back), and that hash
// is wiped once the hour is up. the table is made here the first time it's needed, like the albums' ----------
let recommendationsTable = null;
function withRecommendationsTable(env) {
  if (!recommendationsTable) {
    recommendationsTable = env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS stereo_recommendations (id TEXT PRIMARY KEY, album TEXT NOT NULL, " +
        "sender TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)"
    )
      .run()
      .catch((e) => {
        recommendationsTable = null; // try again next time
        throw e;
      });
  }
  return recommendationsTable;
}

// who sent a recommendation, as a hash (or "" when Cloudflare doesn't say, as on a local test)
async function senderOf(request, env) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!ip) return "";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "\n" + (env.ADMIN_TOKEN || "")));
  return [...new Uint8Array(hash).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function recommend(request, env) {
  await withRecommendationsTable(env);
  const body = await readJson(request);
  const album = oneLine(body.album, 200);
  if (!album) throw new HttpError(400, "which album?");
  const now = Date.now();
  const hourAgo = now - 3600 * 1000;
  const sender = await senderOf(request, env);
  await env.DB.prepare("UPDATE stereo_recommendations SET sender = '' WHERE sender != '' AND created_at < ?")
    .bind(hourAgo)
    .run();
  const { waiting, mine } = await env.DB.prepare(
    "SELECT count(*) AS waiting, coalesce(sum(sender != '' AND sender = ? AND created_at >= ?), 0) AS mine " +
      "FROM stereo_recommendations"
  )
    .bind(sender, hourAgo)
    .first();
  if (mine >= RECOMMEND_PER_HOUR) throw new HttpError(429, "that's a lot of albums for one hour, try again later");
  if (waiting >= MAX_RECOMMENDATIONS) throw new HttpError(429, "the box is full for now, try again another day");
  await env.DB.prepare(
    "INSERT INTO stereo_recommendations (id, album, sender, created_at) VALUES (?, ?, ?, ?)"
  )
    .bind(crypto.randomUUID(), album, sender, now)
    .run();
  return json({ ok: true }, 201);
}

// /post's list (GET), and removing one (DELETE /stereo/recommendations/<id>)
async function recommendationsAdmin(env, method, id) {
  await withRecommendationsTable(env);
  if (method === "GET" && !id) {
    const { results } = await env.DB.prepare(
      "SELECT id, album, created_at FROM stereo_recommendations ORDER BY created_at DESC, rowid DESC LIMIT ?"
    )
      .bind(MAX_RECOMMENDATIONS)
      .all();
    return json({ recommendations: results });
  }
  if (method === "DELETE" && ID_RE.test(id)) {
    const { meta } = await env.DB.prepare("DELETE FROM stereo_recommendations WHERE id = ?").bind(id).run();
    if (!meta.changes) throw new HttpError(404, "no such recommendation");
    return json({ ok: true });
  }
  throw new HttpError(404, "not found");
}

// ---------- stereo's song of the day and its set: any day can have a song (a Spotify song, shown in Spotify's
// player), set ahead from /post or left without one; and there's one full length set (a YouTube video) under it, or
// none. the days are a table of their own, made here the first time it's needed; the set is a row in settings ----------
const SPOTIFY_TRACK_RE = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/([A-Za-z0-9]{10,40})(?:[/?#]|$)/;
const YOUTUBE_RE =
  /^https:\/\/(?:(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[&?#/]|$)/;
const SET_KEY = "stereo-set";

// a day, YYYY-MM-DD, in UTC: today, or some days before or after it
const utcDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

// a Spotify song's link, the same however it was shared (with intl-xx/, ?si=…), or a 400
function spotifyTrack(link) {
  const m = SPOTIFY_TRACK_RE.exec(String(link || "").trim());
  if (!m) throw new HttpError(400, "that isn't a link to a song on Spotify");
  return "https://open.spotify.com/track/" + m[1];
}

// a YouTube video's link, the same whichever way it was shared (youtu.be/…, watch?v=…, live/…), or a 400
function youtubeVideo(link) {
  const m = YOUTUBE_RE.exec(String(link || "").trim());
  if (!m) throw new HttpError(400, "that isn't a link to a YouTube video");
  return "https://www.youtube.com/watch?v=" + m[1];
}

let daysTable = null;
function withDaysTable(env) {
  if (!daysTable) {
    daysTable = (async () => {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS stereo_days (date TEXT PRIMARY KEY, spotify TEXT NOT NULL)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
    })().catch((e) => {
      daysTable = null; // try again next time
      throw e;
    });
  }
  return daysTable;
}

// the set, from its settings row: { youtube }, "" when there's none
function setOut(rows) {
  try {
    const youtube = rows[0] ? JSON.parse(rows[0].value).youtube : "";
    return { youtube: YOUTUBE_RE.test(youtube || "") ? youtube : "" };
  } catch {
    return { youtube: "" };
  }
}

// PUT /stereo/days/<date> { spotify } sets that day's song, DELETE takes it away. days long gone are cleared out on
// the way (the feed only sends from two days back)
async function dayAdmin(request, env, method, date) {
  await withDaysTable(env);
  if (!DATE_RE.test(date || "")) throw new HttpError(404, "not found");
  cleanDate(date);
  if (method === "PUT") {
    const spotify = spotifyTrack((await readJson(request)).spotify);
    await env.DB.prepare("DELETE FROM stereo_days WHERE date < ?").bind(utcDay(-7)).run();
    await env.DB.prepare(
      "INSERT INTO stereo_days (date, spotify) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET spotify = excluded.spotify"
    )
      .bind(date, spotify)
      .run();
    return json({ date, spotify });
  }
  if (method === "DELETE") {
    await env.DB.prepare("DELETE FROM stereo_days WHERE date = ?").bind(date).run();
    return json({ ok: true });
  }
  throw new HttpError(404, "not found");
}

// PUT /stereo/set { youtube }: the full length set, or "" to have none
async function putSet(request, env) {
  await withDaysTable(env);
  const link = String((await readJson(request)).youtube || "").trim();
  if (!link) {
    await env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(SET_KEY).run();
    return json({ youtube: "" });
  }
  const youtube = youtubeVideo(link);
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind(SET_KEY, JSON.stringify({ youtube }))
    .run();
  return json({ youtube });
}

// ---------- monologue: writing, kept in folders. a folder has a name and can sit inside another folder (parent); an
// entry has a title, a one sentence description and its text, which /feed leaves out (it's fetched when an entry is
// opened) ----------

// the monologue tables were added later: until schema.sql has been run again, say so instead of a plain server error
async function needsTables(env, run) {
  try {
    await withParentColumn(env);
    return await run();
  } catch (e) {
    if (/no such table/i.test((e && e.message) || "")) {
      throw new HttpError(503, "the monologue tables are missing: run schema.sql in the D1 console");
    }
    throw e;
  }
}

// subfolders came after the monologue tables: a database made before them gets the folders' parent column the first
// time it's needed, so nothing has to be run by hand. checked once per Worker instance (a table that isn't there yet
// is left for schema.sql)
let parentColumn = null;
function withParentColumn(env) {
  if (!parentColumn) {
    parentColumn = (async () => {
      const { results } = await env.DB.prepare("PRAGMA table_info(monologue_folders)").all();
      if (!results.length || results.some((c) => c.name === "parent")) return;
      try {
        await env.DB.prepare("ALTER TABLE monologue_folders ADD COLUMN parent TEXT").run();
      } catch (e) {
        if (!/duplicate column/i.test((e && e.message) || "")) throw e; // another request added it just now
      }
    })().catch((e) => {
      parentColumn = null; // try again next time
      throw e;
    });
  }
  return parentColumn;
}

const oneLine = (value, max) => cleanText(String(value == null ? "" : value).replace(/\s+/g, " "), max); // no line breaks

// /feed's monologue: the folders in the order they were made (each with the folder it's in, or null), each with its
// entries, newest first
function foldersWithEntries(folderRows, entryRows) {
  const byId = new Map(
    folderRows.map((f) => [f.id, { id: f.id, name: f.name, parent: f.parent || null, entries: [] }])
  );
  entryRows.forEach((e) => {
    const folder = byId.get(e.folder);
    if (folder) {
      folder.entries.push({
        id: e.id,
        title: e.title,
        description: e.description,
        created_at: e.created_at,
        updated_at: e.updated_at,
      });
    }
  });
  return [...byId.values()];
}

async function getEntry(env, id) {
  if (!ID_RE.test(id)) throw new HttpError(404, "no such entry");
  const r = await needsTables(env, () =>
    env.DB.prepare("SELECT * FROM monologue_entries WHERE id = ?").bind(id).first()
  );
  if (!r) throw new HttpError(404, "no such entry");
  return json(
    {
      id: r.id,
      folder: r.folder,
      title: r.title,
      description: r.description,
      body: r.body,
      created_at: r.created_at,
      updated_at: r.updated_at,
    },
    200,
    { "cache-control": "public, max-age=30" } // like /feed: a change shows within half a minute
  );
}

async function monologueAdmin(request, env, method, kind, id) {
  if (id && !ID_RE.test(id)) throw new HttpError(404, "not found");
  if (kind === "folders") {
    if (method === "POST" && !id) return createFolder(request, env);
    if (method === "PATCH" && id) return updateFolder(request, env, id);
    if (method === "DELETE" && id) return deleteFolder(env, id);
  }
  if (kind === "entries") {
    if (method === "POST" && !id) return createEntry(request, env);
    if (method === "PATCH" && id) return updateEntry(request, env, id);
    if (method === "DELETE" && id) return deleteEntry(env, id);
  }
  throw new HttpError(404, "not found");
}

function folderName(value) {
  const name = oneLine(value, 60);
  if (!name) throw new HttpError(400, "a folder needs a name");
  return name;
}

async function hasRow(env, table, id) {
  return !!(await env.DB.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).bind(id).first());
}

// the folder a folder goes in: null (or nothing) for the top, else a folder that exists
async function folderParent(env, value) {
  if (value == null || value === "") return null;
  if (!ID_RE.test(value) || !(await hasRow(env, "monologue_folders", value))) {
    throw new HttpError(400, "no such folder");
  }
  return value;
}

// a folder and everything inside it, all the way down: a recursive query that starts at the folder (UNION, not UNION
// ALL, so it can't go round forever even if folders ever pointed at each other)
const SUBTREE =
  "WITH RECURSIVE tree(id) AS (SELECT ? UNION SELECT f.id FROM monologue_folders f JOIN tree ON f.parent = tree.id)";

async function createFolder(request, env) {
  const body = await readJson(request);
  const name = folderName(body.name);
  const parent = await folderParent(env, body.parent);
  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM monologue_folders").first();
  if (n >= MAX_FOLDERS) throw new HttpError(400, `that's ${MAX_FOLDERS} folders already: delete some first`);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO monologue_folders (id, name, parent, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, name, parent, Date.now())
    .run();
  return json({ id }, 201);
}

async function updateFolder(request, env, id) {
  const body = await readJson(request);
  if (!(await hasRow(env, "monologue_folders", id))) throw new HttpError(404, "no such folder");
  const sets = [];
  const values = [];
  if ("name" in body) {
    sets.push("name = ?");
    values.push(folderName(body.name));
  }
  if ("parent" in body) {
    const parent = await folderParent(env, body.parent);
    // not into itself, nor into anything inside it: that would cut the folder off in a loop
    if (parent) {
      const inside = await env.DB.prepare(SUBTREE + " SELECT 1 FROM tree WHERE id = ?").bind(id, parent).first();
      if (inside) throw new HttpError(400, "a folder can't go inside itself");
    }
    sets.push("parent = ?");
    values.push(parent);
  }
  if (sets.length) {
    await env.DB.prepare(`UPDATE monologue_folders SET ${sets.join(", ")} WHERE id = ?`).bind(...values, id).run();
  }
  return json({ ok: true });
}

async function deleteFolder(env, id) {
  if (!(await hasRow(env, "monologue_folders", id))) throw new HttpError(404, "no such folder");
  // the folder, its subfolders, and every entry in any of them, together
  await env.DB.batch([
    env.DB.prepare(SUBTREE + " DELETE FROM monologue_entries WHERE folder IN (SELECT id FROM tree)").bind(id),
    env.DB.prepare(SUBTREE + " DELETE FROM monologue_folders WHERE id IN (SELECT id FROM tree)").bind(id),
  ]);
  return json({ ok: true });
}

async function entryFolder(env, value) {
  if (!ID_RE.test(value || "") || !(await hasRow(env, "monologue_folders", value))) {
    throw new HttpError(400, "no such folder");
  }
  return value;
}

function entryTitle(value) {
  const title = oneLine(value, 120);
  if (!title) throw new HttpError(400, "an entry needs a title");
  return title;
}

const entryDescription = (value) => oneLine(value, 200);
const entryBody = (value) => cleanText(String(value == null ? "" : value).replace(/\r\n?/g, "\n"), MAX_BODY);

async function createEntry(request, env) {
  const body = await readJson(request);
  const folder = await entryFolder(env, body.folder);
  const title = entryTitle(body.title);
  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM monologue_entries").first();
  if (n >= MAX_ENTRIES) throw new HttpError(400, `that's ${MAX_ENTRIES} entries already: delete some first`);
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO monologue_entries (id, folder, title, description, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(id, folder, title, entryDescription(body.description), entryBody(body.body), now, now)
    .run();
  return json({ id }, 201);
}

async function updateEntry(request, env, id) {
  const body = await readJson(request);
  if (!(await hasRow(env, "monologue_entries", id))) throw new HttpError(404, "no such entry");
  const sets = [];
  const values = [];
  const set = (column, value) => {
    sets.push(column + " = ?");
    values.push(value);
  };
  if ("folder" in body) set("folder", await entryFolder(env, body.folder));
  if ("title" in body) set("title", entryTitle(body.title));
  if ("description" in body) set("description", entryDescription(body.description));
  if ("body" in body) set("body", entryBody(body.body));
  if (sets.length) {
    set("updated_at", Date.now());
    await env.DB.prepare(`UPDATE monologue_entries SET ${sets.join(", ")} WHERE id = ?`).bind(...values, id).run();
  }
  return json({ ok: true });
}

async function deleteEntry(env, id) {
  if (!(await hasRow(env, "monologue_entries", id))) throw new HttpError(404, "no such entry");
  await env.DB.prepare("DELETE FROM monologue_entries WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

// ---------- media files ----------
async function putMedia(request, env, key) {
  if (!KEY_RE.test(key)) throw new HttpError(400, "bad file name");
  if (!request.body) throw new HttpError(400, "empty body");
  const ext = key.split(".").pop();
  await env.MEDIA.put(key, request.body, { httpMetadata: { contentType: TYPES[ext] } });
  return json({ key }, 201);
}

async function getMedia(request, env, key) {
  if (!KEY_RE.test(key)) throw new HttpError(404, "not found");
  const hasRange = request.headers.has("range");
  const obj = await env.MEDIA.get(key, { range: hasRange ? request.headers : undefined, onlyIf: request.headers });
  if (!obj) throw new HttpError(404, "not found");

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "public, max-age=31536000, immutable"); // file names are never reused

  if (!("body" in obj)) return new Response(null, { status: 304, headers }); // the browser's copy is current
  if (request.method === "HEAD") {
    headers.set("content-length", String(obj.size));
    return new Response(null, { status: 200, headers });
  }
  if (hasRange && obj.range) {
    const r = obj.range;
    // R2 hands back { offset, length } or { suffix }; keys can be present but undefined, so check values, not keys
    const suffix = r.suffix != null ? Math.min(r.suffix, obj.size) : null;
    const start = suffix != null ? obj.size - suffix : r.offset || 0;
    const end = suffix != null || r.length == null ? obj.size - 1 : Math.min(start + r.length, obj.size) - 1;
    headers.set("content-range", `bytes ${start}-${end}/${obj.size}`);
    headers.set("content-length", String(end - start + 1));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set("content-length", String(obj.size));
  return new Response(obj.body, { status: 200, headers });
}
