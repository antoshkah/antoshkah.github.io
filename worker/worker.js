// feed api: a Cloudflare Worker that stores media in R2 and moments in D1.
//
// bindings (set in the dashboard):
//   MEDIA            R2 bucket
//   DB               D1 database (run schema.sql once)
//   ADMIN_TOKEN      secret: the password the /post page sends
//   ALLOWED_ORIGINS  variable: comma separated sites allowed to call the api, e.g. "https://apalmeirim.github.io"
//
// public:   GET    /feed            { moments, archive, stereo, monologue }   every moment carries its like count;
//                                   stereo is { genres: [ { name, bg, song, artist, spotify, apple } ] } or null
//                                   (not set yet); bg is the colour Spotify's player paints behind the song ("" without
//                                   a Spotify link), song and artist what the stereo list shows beside the name;
//                                   monologue is { folders: [ { id, name, parent, entries: [ { id, title,
//                                   description, created_at, updated_at } ] } ] }, without the entries' text (see
//                                   below). the folders are a flat list: parent is the folder it's in, or null
//           GET    /m/<key>         a media file (supports Range, so videos can seek)
//           POST   /like/<id>       { liked: true | false } adds or takes back one like on a moment → { likes }
//           GET    /monologue/entries/<id>   one monologue entry with its text: { id, folder, title, description,
//                                   body, created_at, updated_at }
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
//           PUT    /stereo          { genres: [ { name, bg, song, artist, spotify, apple } ] }   the stereo page's
//                                   genres and their songs, as Spotify and Apple Music links. a missing bg is read
//                                   from Spotify here, a missing song and artist from Apple (else Spotify)
//           GET    /stereo/bg?link= { bg }   the colour Spotify's player has for a link, for /post's preview
//           POST   /monologue/folders        { name, parent? }   a new folder, at the top or inside another
//           PATCH  /monologue/folders/<id>   any of { name, parent } (parent moves it: a folder id, or null for the
//                                   top; never into itself or one of its own subfolders)
//           DELETE /monologue/folders/<id>   removes the folder, its subfolders, and every entry in them
//           POST   /monologue/entries        { folder, title, description, body }   a new entry in a folder
//           PATCH  /monologue/entries/<id>   any of { folder, title, description, body } (folder moves it)
//           DELETE /monologue/entries/<id>   removes one entry

const MAX_MEDIA = 9; // the cover + 8 more
const MAX_ARCHIVE = 100;
const MAX_GENRES = 1000; // stereo's list: a song a day for a few years
const MAX_LOOKUPS = 20; // links read from Spotify and Apple in one save (each can take 2 of a Worker's 50 requests)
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
  const sub = rawSub ? decodeURIComponent(rawSub) : ""; // monologue's /monologue/<kind>/<id>

  if (method === "GET" && path === "/feed") return getFeed(env, url.origin);
  if ((method === "GET" || method === "HEAD") && section === "m" && id) return getMedia(request, env, id);
  if (method === "POST" && section === "like" && id) return like(request, env, id);
  if (method === "GET" && section === "monologue" && id === "entries" && sub) return getEntry(env, sub);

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
  if (method === "PUT" && path === "/stereo") return putStereo(request, env);
  if (method === "GET" && path === "/stereo/bg") return json({ bg: await spotifyBg(url.searchParams.get("link")) });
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
  const [{ results }, likeRows, archiveRows, stereoRows, folderRows, entryRows] = await Promise.all([
    env.DB.prepare("SELECT * FROM moments ORDER BY date DESC, created_at DESC LIMIT 2000").all(),
    allOrNothing(env.DB.prepare("SELECT key, count FROM likes WHERE count > 0")),
    allOrNothing(env.DB.prepare("SELECT * FROM archive ORDER BY created_at DESC LIMIT ?").bind(MAX_ARCHIVE)),
    allOrNothing(env.DB.prepare("SELECT value FROM settings WHERE key = 'stereo'")),
    allOrNothing(
      env.DB.prepare("SELECT id, name, parent FROM monologue_folders ORDER BY created_at ASC LIMIT ?").bind(MAX_FOLDERS)
    ),
    allOrNothing(
      env.DB.prepare(
        "SELECT id, folder, title, description, created_at, updated_at FROM monologue_entries ORDER BY created_at DESC LIMIT ?"
      ).bind(MAX_ENTRIES)
    ),
  ]);
  let stereo = null;
  try {
    if (stereoRows.length) stereo = JSON.parse(stereoRows[0].value);
  } catch {}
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
      stereo,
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

// ---------- stereo: the genres in its list, each with one song as a Spotify and an Apple Music link ----------
const SPOTIFY_RE = /^https:\/\/open\.spotify\.com\/(intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/[A-Za-z0-9]{10,40}([?#].*)?$/;
const APPLE_RE = /^https:\/\/(embed\.)?music\.apple\.com\/[a-z]{2}\/(album|song|playlist|music-video|artist)\/[^\s]+$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;

function cleanLink(value, re, name) {
  const link = cleanText(value, 400);
  if (link && !re.test(link)) throw new HttpError(400, "that isn't a " + name + " link: " + link);
  return link;
}

// Spotify's embed page for a link (the player people see), or "" if the link isn't Spotify's or it can't be read.
// the colour and the song are both read from it
async function spotifyPage(link) {
  const m = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/.exec(link || "");
  if (!m) return "";
  try {
    const res = await fetch(`https://open.spotify.com/embed/${m[1]}/${m[2]}`, { cf: { cacheTtl: 3600 } });
    return res.ok ? await res.text() : "";
  } catch {
    return "";
  }
}

// the colour Spotify's player paints behind a song (picked from its cover): its embed page sets it as a css
// variable on the player, --dynamic-background-base: rgba(r, g, b, a). "" if it can't be found
function bgIn(page) {
  const c = /--dynamic-background-base:\s*rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(page);
  return c ? "#" + c.slice(1, 4).map((n) => Math.min(255, +n).toString(16).padStart(2, "0")).join("") : "";
}

async function spotifyBg(link) {
  return bgIn(await spotifyPage(link));
}

// the song and artist on Spotify's player: the embed page's data (__NEXT_DATA__) names what the link is, with its
// artists (or, for an album or playlist, who it's by). null if it can't be found
function songIn(page) {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(page);
  if (!m) return null;
  try {
    const e = JSON.parse(m[1]).props.pageProps.state.data.entity;
    const artist = Array.isArray(e.artists) && e.artists.length ? e.artists.map((a) => a.name).join(", ") : e.subtitle;
    return e.name || e.title ? { song: e.name || e.title, artist: artist || "" } : null;
  } catch {
    return null;
  }
}

// the song and artist of an Apple Music link, from Apple's public lookup by the song's id (?i= on an album link, or
// a song link's last part; an album link alone gives the album). null if there's no id or Apple doesn't answer
async function appleSong(link) {
  let u;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  const parts = u.pathname.split("/").filter(Boolean); // [country, type, name?, id]
  const id = u.searchParams.get("i") || (/^(song|album)$/.test(parts[1]) ? parts[parts.length - 1] : "");
  if (!/^\d+$/.test(id)) return null;
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${id}&country=${parts[0]}`, { cf: { cacheTtl: 86400 } });
    if (!res.ok) return null;
    const r = ((await res.json()).results || [])[0];
    return r ? { song: r.trackName || r.collectionName || "", artist: r.artistName || "" } : null;
  } catch {
    return null;
  }
}

async function putStereo(request, env) {
  const body = await readJson(request);
  if (!Array.isArray(body.genres) || !body.genres.length || body.genres.length > MAX_GENRES) {
    throw new HttpError(400, `between 1 and ${MAX_GENRES} genres`);
  }
  const genres = body.genres.map((g) => {
    const name = cleanText(g && g.name, 24);
    if (!name) throw new HttpError(400, "every genre needs a name");
    return {
      name,
      bg: COLOR_RE.test((g.bg || "").trim()) ? g.bg.trim().toLowerCase() : "",
      song: cleanText(g && g.song, 120),
      artist: cleanText(g && g.artist, 120),
      spotify: cleanLink(g.spotify, SPOTIFY_RE, "Spotify"),
      apple: cleanLink(g.apple, APPLE_RE, "Apple Music"),
    };
  });
  // what's sent is kept (/post sends back what it loaded, and clears it when a link changes); only what's missing is
  // read from Spotify and Apple, for at most MAX_LOOKUPS genres a save: the rest get theirs on a later save
  let lookups = MAX_LOOKUPS;
  await Promise.all(
    genres.map(async (g) => {
      if (!g.spotify) g.bg = "";
      if (!g.spotify && !g.apple) g.song = g.artist = "";
      const needBg = g.spotify && !g.bg;
      const needSong = (g.spotify || g.apple) && !g.song;
      if ((!needBg && !needSong) || lookups-- <= 0) return;
      const page = g.spotify ? await spotifyPage(g.spotify) : "";
      if (needBg) g.bg = bgIn(page);
      if (needSong) {
        const found = (g.apple && (await appleSong(g.apple))) || songIn(page);
        if (found) {
          g.song = cleanText(found.song, 120);
          g.artist = cleanText(found.artist, 120);
        }
      }
    })
  );
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('stereo', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify({ genres }))
    .run();
  return json({ genres });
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
