// turning picked files into upload-ready media, all on this device: photos are resized and re-encoded (which also
// drops their EXIF, GPS included), big videos are re-encoded to 1080p, archive photos are cropped to a square.
const FULL_PX = 2048; // long edge of uploaded photos
const THUMB_PX = 720; // long edge of thumbnails and video posters
export const MAX_VIDEO_MB = 95; // the Worker's free plan accepts request bodies up to 100 MB
const ARCHIVE_PX = 1600; // side of an uploaded archive photo
const ARCHIVE_THUMB_PX = 512; // side of its thumbnail (what the sphere shows)

export const isMedia = (f) => /^(image|video)\//.test(f.type) || /\.(heic|heif|mov)$/i.test(f.name);
export const isImage = (f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name);
const isVideo = (f) => f.type.startsWith("video/") || /\.mov$/i.test(f.name);

function once(target, event, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(reject, new Error("timed out")), ms);
    function done(fn, v) {
      clearTimeout(timer);
      target.removeEventListener(event, ok);
      target.removeEventListener("error", bad);
      fn(v);
    }
    const ok = () => done(resolve);
    const bad = () => done(reject, new Error("unreadable"));
    target.addEventListener(event, ok);
    target.addEventListener("error", bad);
  });
}

function drawScaled(source, w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

// webp where the browser can make it, jpeg otherwise (older safari). redrawing drops all EXIF, GPS included
function encode(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality)).then((b) =>
    b && b.type === "image/webp"
      ? b
      : new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", Math.min(0.92, quality + 0.04)))
  );
}

export const extOf = (blob) => (blob.type === "image/webp" ? "webp" : "jpg");

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode(); // <img> applies the EXIF rotation, so phone photos come out the right way up
  } catch {
    URL.revokeObjectURL(url);
    const heic = /hei[cf]/i.test(file.type + file.name);
    throw new Error(heic ? "HEIC isn't readable here, pick it from the phone's photo library" : "can't read this image");
  }
  return { img, done: () => URL.revokeObjectURL(url) };
}

async function prepareImage(file) {
  const { img, done } = await loadImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const full = await encode(drawScaled(img, w, h, FULL_PX), 0.82);
  const thumb = await encode(drawScaled(img, w, h, THUMB_PX), 0.78);
  done();
  const fs = Math.min(1, FULL_PX / Math.max(w, h));
  return {
    kind: "image",
    w: Math.round(w * fs),
    h: Math.round(h * fs),
    full,
    thumb,
    src: URL.createObjectURL(full),
    thumbSrc: URL.createObjectURL(thumb),
  };
}

// ---------- video compression ----------
// big or 4K clips are re-encoded on this device to 1080p H.264 (mp4) with Mediabunny, loaded only when needed.
// one video at a time, so a phone doesn't try to encode five 4K clips at once.
const MEDIABUNNY = "https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/dist/bundles/mediabunny.min.mjs";
const VIDEO_PX = 1920; // long edge of uploaded videos (1080p)
const VIDEO_BITRATE = 6_000_000; // 6 Mbps: sharp at 1080p, about 45 MB a minute
const KEEP_UNDER_MB = 25; // small clips that are already 1080p or less are uploaded as they are
let mediabunny = null;
let videoQueue = Promise.resolve();

function compressVideo(file, onProgress) {
  const run = videoQueue.then(() => compressNow(file, onProgress));
  videoQueue = run.catch(() => {});
  return run;
}

const keep = (file, why) => (console.info("keeping the original video: " + why), file);

// resolves to the smaller mp4, or to the original file when it's already fine or this browser can't re-encode
async function compressNow(file, onProgress) {
  if (!("VideoEncoder" in window)) return keep(file, "no VideoEncoder in this browser");
  try {
    mediabunny = mediabunny || (await import(/* @vite-ignore */ MEDIABUNNY));
    const M = mediabunny;
    const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return keep(file, "no video track");
    const w = track.displayWidth;
    const h = track.displayHeight;
    const long = Math.max(w, h);
    if (long <= VIDEO_PX && file.size < KEEP_UNDER_MB * 1048576) return keep(file, "already small");

    const scale = Math.min(1, VIDEO_PX / long);
    const even = (n) => Math.max(2, Math.round(n / 2) * 2);
    const size = { width: even(w * scale), height: even(h * scale) };
    if (!(await M.canEncodeVideo("avc", size))) return keep(file, "can't encode H.264 here");

    const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: "in-memory" }), target: new M.BufferTarget() });
    const conversion = await M.Conversion.init({
      input,
      output,
      video: Object.assign({ fit: "fill", codec: "avc", quality: new M.Quality({ bitrate: VIDEO_BITRATE }), forceTranscode: true }, size),
      audio: { codec: "aac" },
      showWarnings: false,
    });
    if (!conversion.isValid) return keep(file, "can't convert: " + conversion.discardedTracks.map((d) => d.reason).join(", "));
    conversion.onProgress = (p) => onProgress && onProgress(p);
    await conversion.execute();

    const out = new Blob([output.target.buffer], { type: "video/mp4" });
    return out.size < file.size ? out : keep(file, "compressed copy wasn't smaller");
  } catch (e) {
    console.warn("video compression failed, uploading the original", e);
    return file;
  }
}

async function prepareVideo(original, onProgress) {
  const file = await compressVideo(original, onProgress);
  const mb = file.size / 1048576;
  if (mb > MAX_VIDEO_MB) throw new Error(`too big (${mb.toFixed(0)} MB, max ${MAX_VIDEO_MB}) even after compressing: trim it`);
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  try {
    await once(v, "loadedmetadata", 15000);
    if (!v.videoWidth) throw new Error("no picture");
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("this browser can't play it (HEVC?): set the camera to 'most compatible'");
  }
  let poster = null;
  try {
    // 4K phone clips decode slowly, so give each step time; fall back to the very first frame if seeking stalls
    if (v.readyState < 2) await once(v, "loadeddata", 20000);
    try {
      v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
      await once(v, "seeked", 20000);
    } catch {}
    if (v.readyState >= 2) poster = await encode(drawScaled(v, v.videoWidth, v.videoHeight, THUMB_PX), 0.78);
  } catch {} // no poster is fine: the feed shows the video's first frame instead
  const webm = file.type === "video/webm";
  return {
    kind: "video",
    w: v.videoWidth,
    h: v.videoHeight,
    duration: Math.round((v.duration || 0) * 10) / 10,
    full: file,
    contentType: webm ? "video/webm" : "video/mp4", // .mov from phones plays fine labelled as mp4
    ext: webm ? "webm" : "mp4",
    poster,
    src: url,
    posterSrc: poster ? URL.createObjectURL(poster) : "",
  };
}

// a photo or video for a moment. onProgress(0..1) while a video is being compressed
export const prepareMedia = (file, onProgress) => (isVideo(file) ? prepareVideo(file, onProgress) : prepareImage(file));

// ---------- archive: the biggest square from the middle of the photo ----------
function drawSquare(img, max) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const side = Math.min(w, h);
  const out = Math.min(max, side);
  const c = document.createElement("canvas");
  c.width = out;
  c.height = out;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
  return c;
}

export async function prepareSquare(file) {
  const { img, done } = await loadImage(file);
  const fullCanvas = drawSquare(img, ARCHIVE_PX);
  const full = await encode(fullCanvas, 0.82);
  const thumb = await encode(drawSquare(img, ARCHIVE_THUMB_PX), 0.78);
  done();
  return { w: fullCanvas.width, h: fullCanvas.height, full, thumb, thumbSrc: URL.createObjectURL(thumb) };
}

// frees the previews' memory
export function release(media) {
  if (media) ["src", "thumbSrc", "posterSrc"].forEach((k) => media[k] && URL.revokeObjectURL(media[k]));
}
