// feed api: a Cloudflare Worker that stores media in R2 and moments in D1.
//
// bindings (set in the dashboard):
//   MEDIA            R2 bucket
//   DB               D1 database (run schema.sql once)
//   ADMIN_TOKEN      secret: the password the /post page sends
//   ALLOWED_ORIGINS  variable: comma separated sites allowed to call the api, e.g. "https://apalmeirim.github.io"
//
// public:   GET    /feed            { moments }
//           GET    /m/<key>         a media file (supports Range, so videos can seek)
// admin:    GET    /me              checks the token
//           PUT    /m/<key>         upload one file (body = the file)
//           POST   /moments         { title, description, location, backdrop, date, media: [ { kind, key, thumb?, poster?, w, h, duration? } ] }
//                                   (the first media item is the cover; backdrop: true = blurred cover behind its page)
//           PATCH  /moments/<id>    any of { title, description, location, backdrop, date }
//           DELETE /moments/<id>    removes the moment and its files

const MAX_MEDIA = 9; // the cover + 8 more
const KEY_RE = /^[a-z0-9]+-[a-f0-9]{12}(-[tp])?\.(webp|jpg|mp4|webm)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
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
  const [, section, rawId] = path.split("/");
  const id = rawId ? decodeURIComponent(rawId) : "";

  if (method === "GET" && path === "/feed") return getFeed(env, url.origin);
  if ((method === "GET" || method === "HEAD") && section === "m" && id) return getMedia(request, env, id);

  // everything below needs the admin token
  await requireAdmin(request, env);

  if (method === "GET" && path === "/me") return json({ ok: true });
  if (method === "PUT" && section === "m" && id) return putMedia(request, env, id);
  if (section === "moments") {
    if (method === "POST" && !id) return createMoment(request, env);
    if (method === "PATCH" && id) return updateMoment(request, env, id);
    if (method === "DELETE" && id) return deleteMoment(env, id);
  }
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

// ---------- moments ----------
async function getFeed(env, base) {
  const { results } = await env.DB.prepare("SELECT * FROM moments ORDER BY date DESC, created_at DESC LIMIT 2000").all();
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
        media: JSON.parse(r.media).map((x) => ({
          kind: x.kind,
          src: file(x.key),
          thumb: file(x.thumb),
          poster: file(x.poster),
          w: x.w,
          h: x.h,
          duration: x.duration,
        })),
      })),
    },
    200,
    { "cache-control": "public, max-age=30" } // new moments show up within half a minute
  );
}

async function createMoment(request, env) {
  const body = await readJson(request);
  if (!Array.isArray(body.media) || !body.media.length || body.media.length > MAX_MEDIA) {
    throw new HttpError(400, `a cover and up to ${MAX_MEDIA - 1} more`);
  }
  const title = cleanText(body.title, 120);
  if (!title) throw new HttpError(400, "a moment needs a title");
  const media = [];
  for (const x of body.media) {
    if (x.kind !== "image" && x.kind !== "video") throw new HttpError(400, "bad media kind");
    if (!x.key) throw new HttpError(400, "missing media key");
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
  const row = await env.DB.prepare("SELECT id FROM moments WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "no such moment");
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
  if (sets.length) await env.DB.prepare(`UPDATE moments SET ${sets.join(", ")} WHERE id = ?`).bind(...values, id).run();
  return json({ ok: true });
}

async function deleteMoment(env, id) {
  const row = await env.DB.prepare("SELECT media FROM moments WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "no such moment");
  const keys = JSON.parse(row.media).flatMap((x) => [x.key, x.thumb, x.poster]).filter(Boolean);
  if (keys.length) await env.MEDIA.delete(keys);
  await env.DB.prepare("DELETE FROM moments WHERE id = ?").bind(id).run();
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
