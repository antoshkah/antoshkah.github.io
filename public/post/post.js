// admin page: make moments (a cover, a title, a date, an optional location, more photos and a description),
// and edit or delete them. photos are shrunk on the device; the preview uses the real feed.
// the archive tab adds square photos to the feed's archive (cropped to a square from the middle on this device).
// the api address and admin token live in this browser's localStorage only.
(function () {
  const LS_API = "feed-admin-api";
  const LS_TOKEN = "feed-admin-token";
  const FULL_PX = 2048; // long edge of uploaded photos
  const THUMB_PX = 720; // long edge of thumbnails and video posters
  const MAX_VIDEO_MB = 95; // the Worker's free plan accepts request bodies up to 100 MB
  const MAX_MORE = 8; // photos besides the cover

  const $ = (id) => document.getElementById(id);
  const cfg = window.FEED_CONFIG || {};

  let api = (localStorage.getItem(LS_API) || cfg.api || "").replace(/\/+$/, "");
  let token = localStorage.getItem(LS_TOKEN) || "";
  let connected = false;
  let feed = { moments: [] }; // the live feed, or demo data when not connected
  // a picked file: { id, file, state: "processing" | "ready" | "error", error?, media? }
  let cover = null;
  let items = []; // the other photos, in order
  let busy = false;

  // ---------- api ----------
  async function request(method, path, body) {
    const res = await fetch(api + path, {
      method,
      headers: Object.assign({ authorization: "Bearer " + token }, body ? { "content-type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "error " + res.status);
    return data;
  }

  function setStatus(text, ok) {
    $("status").textContent = text;
    $("status").classList.toggle("is-ok", !!ok);
  }

  async function loadFeed() {
    if (connected) {
      try {
        const res = await fetch(api + "/feed", { cache: "no-store" });
        if (res.ok) feed = await res.json();
      } catch {}
    } else {
      feed = Feed.demoData();
    }
    renderMomentList();
    renderArchiveList();
  }

  async function checkConnection() {
    connected = false;
    if (!api || !token) setStatus("not connected · demo data, preview only");
    else {
      setStatus("connecting…");
      try {
        await request("GET", "/me");
        connected = true;
        setStatus("connected", true);
      } catch (e) {
        setStatus("not connected · " + e.message);
      }
    }
    document.body.classList.toggle("is-offline", !connected);
    refreshButtons();
    await loadFeed();
  }

  // ---------- tabs ----------
  document.querySelectorAll(".pa-tabs [data-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".pa-tabs [data-tab]").forEach((t) => t.classList.toggle("is-on", t === tab));
      document.querySelectorAll("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== tab.dataset.tab));
    });
  });

  // ---------- turning files into upload-ready media ----------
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

  const extOf = (blob) => (blob.type === "image/webp" ? "webp" : "jpg");

  async function prepareImage(file) {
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
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const full = await encode(drawScaled(img, w, h, FULL_PX), 0.82);
    const thumb = await encode(drawScaled(img, w, h, THUMB_PX), 0.78);
    URL.revokeObjectURL(url);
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
      mediabunny = mediabunny || (await import(MEDIABUNNY));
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

  const isMedia = (f) => /^(image|video)\//.test(f.type) || /\.(heic|heif|mov)$/i.test(f.name);

  // starts shrinking a file; calls render when it's done (or failed)
  function pick(file, render) {
    const item = { id: Math.random().toString(36).slice(2), file, state: "processing" };
    const isVideo = file.type.startsWith("video/") || /\.mov$/i.test(file.name);
    // progress is written straight into the item's message, so the list isn't rebuilt on every tick
    const onProgress = (p) => {
      item.progress = p;
      document.querySelectorAll(`[data-progress="${item.id}"]`).forEach((el) => (el.textContent = progressText(item)));
    };
    (isVideo ? prepareVideo(file, onProgress) : prepareImage(file))
      .then((media) => {
        item.media = media;
        item.state = "ready";
      })
      .catch((e) => {
        item.state = "error";
        item.error = e.message;
      })
      .finally(render);
    return item;
  }

  const progressText = (item) => (item.progress != null ? `compressing ${Math.floor(item.progress * 100)}%` : "…");

  function release(item) {
    if (item && item.media) ["src", "thumbSrc", "posterSrc"].forEach((k) => item.media[k] && URL.revokeObjectURL(item.media[k]));
  }

  function setCover(file) {
    release(cover);
    cover = pick(file, renderCover);
    renderCover();
  }

  function addFiles(fileList) {
    const files = [...fileList].filter(isMedia);
    const room = MAX_MORE - items.length;
    if (files.length > room) alert(`up to ${MAX_MORE} more photos: added the first ${Math.max(0, room)}`);
    files.slice(0, Math.max(0, room)).forEach((file) => items.push(pick(file, renderItems)));
    renderItems();
  }

  function removeItem(id) {
    release(items.find((x) => x.id === id));
    items = items.filter((x) => x.id !== id);
    renderItems();
  }

  function moveItem(id, dir) {
    const i = items.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    renderItems();
  }

  // swap one of the other photos with the cover
  function makeCover(id) {
    const i = items.findIndex((x) => x.id === id);
    if (i < 0) return;
    const old = cover;
    cover = items[i];
    if (old) items[i] = old;
    else items.splice(i, 1);
    renderCover();
    renderItems();
  }

  // the cover as it will look in the feed: 16:9, title and date over it, updating as you type
  function renderCover() {
    const box = $("cover");
    $("cover-drop").hidden = !!cover;
    box.hidden = !cover;
    box.innerHTML = "";
    if (cover) {
      const frame = document.createElement("div");
      frame.className = "mo-cover";
      if (cover.state === "ready") {
        const m = cover.media;
        const img = document.createElement(m.kind === "video" && !m.posterSrc ? "video" : "img");
        if (img.tagName === "VIDEO") {
          img.muted = true;
          img.src = m.src + "#t=0.5";
        } else img.src = m.kind === "video" ? m.posterSrc : m.src;
        img.alt = "";
        frame.appendChild(img);
      } else {
        const msg = document.createElement("span");
        msg.className = "pa-item-msg";
        msg.textContent = cover.state === "processing" ? progressText(cover) : cover.error;
        msg.dataset.progress = cover.id;
        frame.appendChild(msg);
      }
      const over = document.createElement("div");
      over.className = "mo-over";
      const title = document.createElement("h2");
      title.className = "mo-title";
      title.id = "cover-title";
      const date = document.createElement("span");
      date.className = "mo-date";
      date.id = "cover-date";
      over.append(title, date);
      frame.appendChild(over);

      const change = document.createElement("label");
      change.className = "pa-btn pa-btn-small pa-change";
      change.textContent = "change cover";
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*,video/*";
      input.hidden = true;
      input.addEventListener("change", () => input.files[0] && setCover(input.files[0]));
      change.appendChild(input);
      box.append(frame, change);
      updateCoverText();
    }
    refreshButtons();
  }

  function updateCoverText() {
    const title = $("cover-title");
    if (!title) return;
    title.textContent = $("title").value.trim() || "title";
    title.classList.toggle("is-placeholder", !$("title").value.trim());
    $("cover-date").textContent = Feed.fmtDate($("date").value || Feed.today());
  }

  function renderItems() {
    const list = $("items");
    list.innerHTML = "";
    items.forEach((item, idx) => {
      const li = document.createElement("li");
      li.className = "pa-item is-" + item.state;
      if (item.state === "ready") {
        const m = item.media;
        const preview = document.createElement(m.kind === "video" && !m.posterSrc ? "video" : "img");
        if (preview.tagName === "VIDEO") {
          preview.muted = true;
          preview.src = m.src + "#t=0.5";
        } else preview.src = m.kind === "video" ? m.posterSrc : m.thumbSrc;
        preview.alt = "";
        li.appendChild(preview);
        const meta = document.createElement("span");
        meta.className = "pa-item-meta";
        meta.textContent = (m.kind === "video" ? Math.round(m.duration) + "s · " : "") + (m.full.size / 1048576).toFixed(1) + " MB";
        li.appendChild(meta);
      } else {
        const p = document.createElement("span");
        p.className = "pa-item-msg";
        p.textContent = item.state === "processing" ? progressText(item) : item.error;
        p.dataset.progress = item.id;
        li.appendChild(p);
      }
      const tools = document.createElement("div");
      tools.className = "pa-item-tools";
      const mk = (label, txt, fn, hidden) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = txt;
        b.title = label;
        b.setAttribute("aria-label", label);
        b.hidden = !!hidden;
        b.addEventListener("click", fn);
        tools.appendChild(b);
      };
      mk("move earlier", "‹", () => moveItem(item.id, -1), idx === 0);
      mk("make this the cover", "★", () => makeCover(item.id), item.state !== "ready");
      mk("remove", "×", () => removeItem(item.id));
      mk("move later", "›", () => moveItem(item.id, 1), idx === items.length - 1);
      li.appendChild(tools);
      list.appendChild(li);
    });
    $("count").textContent = items.length ? `(${items.length}/${MAX_MORE})` : `(optional, up to ${MAX_MORE})`;
    $("drop").hidden = items.length >= MAX_MORE;
    refreshButtons();
  }

  function refreshButtons() {
    const processing = (cover && cover.state === "processing") || items.some((x) => x.state === "processing");
    const ok = !busy && !processing && cover && cover.state === "ready";
    $("preview").disabled = !ok;
    $("submit").disabled = !ok || !connected;
    $("submit").title = connected ? "" : "connect in settings first";
    refreshArchiveButton();
  }

  $("cover-file").addEventListener("change", (e) => {
    if (e.target.files[0]) setCover(e.target.files[0]);
    e.target.value = "";
  });
  $("file").addEventListener("change", (e) => {
    addFiles(e.target.files);
    e.target.value = "";
  });

  // drag and drop on a computer
  function droppable(zone, onFiles) {
    ["dragenter", "dragover"].forEach((ev) =>
      zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.add("is-over");
      })
    );
    ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove("is-over")));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      onFiles([...e.dataTransfer.files].filter(isMedia));
    });
  }
  droppable($("cover-drop"), (files) => {
    if (!files.length) return;
    setCover(files[0]); // drop several on the cover: the first is the cover, the rest go below
    if (files.length > 1) addFiles(files.slice(1));
  });
  droppable($("drop"), addFiles);

  $("date").value = Feed.today();
  $("title").addEventListener("input", updateCoverText);
  $("date").addEventListener("input", updateCoverText);

  // ---------- preview: the real feed with the new moment in it ----------
  function toFeedMedia(m) {
    return m.kind === "video"
      ? { kind: "video", src: m.src, poster: m.posterSrc, w: m.w, h: m.h, duration: m.duration }
      : { kind: "image", src: m.src, thumb: m.thumbSrc, w: m.w, h: m.h };
  }

  const readyItems = () => items.filter((x) => x.state === "ready");

  function draft() {
    return {
      title: $("title").value.trim(),
      date: $("date").value || Feed.today(),
      location: $("location").value.trim(),
      description: $("description").value.trim(),
      backdrop: $("backdrop").checked,
    };
  }

  $("preview").addEventListener("click", () => {
    const moment = Object.assign(draft(), {
      id: "preview",
      created_at: Date.now(),
      media: [cover].concat(readyItems()).map((x) => toFeedMedia(x.media)),
    });
    $("preview-dialog").showModal();
    $("preview-dialog").scrollTop = 0;
    const view = Feed.mount($("preview-feed"), { moments: [moment].concat(feed.moments) }, { hash: false });
    view.open("preview"); // straight into the moment; close it to see the card in the feed
  });
  $("preview-close").addEventListener("click", () => $("preview-dialog").close());

  // ---------- post ----------
  function newKey() {
    const rand = crypto.getRandomValues(new Uint8Array(6));
    return Date.now().toString(36) + "-" + [...rand].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function put(key, blob, contentType, onProgress) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("PUT", api + "/m/" + key);
      x.setRequestHeader("authorization", "Bearer " + token);
      x.setRequestHeader("content-type", contentType);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded);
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

  function progress(text, fraction) {
    $("progress").hidden = false;
    $("progress-text").textContent = text;
    $("progress-fill").style.transform = "scaleX(" + (fraction || 0) + ")";
  }

  $("submit").addEventListener("click", async () => {
    if (!cover || cover.state !== "ready" || !connected) return;
    if (!$("title").value.trim()) {
      alert("give the moment a title first: it goes on the cover.");
      $("title").focus();
      return;
    }
    busy = true;
    refreshButtons();

    const uploads = []; // [key, blob, content type]
    const media = [cover].concat(readyItems()).map(({ media: m }) => {
      const base = newKey();
      const entry = { kind: m.kind, w: m.w, h: m.h };
      if (m.kind === "image") {
        entry.key = base + "." + extOf(m.full);
        entry.thumb = base + "-t." + extOf(m.thumb);
        uploads.push([entry.key, m.full, m.full.type], [entry.thumb, m.thumb, m.thumb.type]);
      } else {
        entry.key = base + "." + m.ext;
        entry.duration = m.duration;
        uploads.push([entry.key, m.full, m.contentType]);
        if (m.poster) {
          entry.poster = base + "-p." + extOf(m.poster);
          uploads.push([entry.poster, m.poster, m.poster.type]);
        }
      }
      return entry;
    });

    const total = uploads.reduce((n, u) => n + u[1].size, 0);
    let done = 0;
    try {
      for (let k = 0; k < uploads.length; k++) {
        const [key, blob, ct] = uploads[k];
        await put(key, blob, ct, (loaded) => progress(`uploading ${k + 1} / ${uploads.length}`, (done + loaded) / total));
        done += blob.size;
      }
      progress("saving…", 1);
      await request("POST", "/moments", Object.assign(draft(), { media }));
      progress("posted ✓", 1);
      release(cover);
      cover = null;
      items.forEach(release);
      items = [];
      ["title", "location", "description"].forEach((id) => ($(id).value = ""));
      $("backdrop").checked = false;
      $("date").value = Feed.today();
      renderCover();
      renderItems();
      await loadFeed();
    } catch (e) {
      progress("failed: " + e.message + " · nothing was posted, try again", done / total);
    } finally {
      busy = false;
      refreshButtons();
    }
  });

  // ---------- moments list: edit / delete ----------
  function thumbOf(item) {
    return item ? (item.kind === "video" ? item.poster || "" : item.thumb || item.src) : "";
  }

  function renderMomentList() {
    const list = $("moment-list");
    list.innerHTML = "";
    const moments = Feed.prepare(feed).moments;
    if (!moments.length) {
      const p = document.createElement("p");
      p.className = "pa-hint";
      p.textContent = "no moments yet.";
      list.appendChild(p);
    }
    moments.forEach((m) => {
      const li = document.createElement("li");
      li.className = "pa-row";
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = thumbOf(m.cover);
      const txt = document.createElement("div");
      txt.className = "pa-row-text";
      const b = document.createElement("b");
      b.textContent = m.title || "untitled";
      const s = document.createElement("span");
      s.textContent = [Feed.fmtDate(m.date), m.location, m.media.length + (m.media.length === 1 ? " photo" : " photos")].filter(Boolean).join(" · ");
      txt.append(b, s);
      li.append(img, txt);
      [["edit", () => openMomentEditor(m)], ["delete", (btn) => deleteMoment(m, btn)]].forEach(([label, fn]) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pa-btn pa-btn-small pa-needs-connection";
        btn.textContent = label;
        btn.addEventListener("click", () => fn(btn));
        li.appendChild(btn);
      });
      list.appendChild(li);
    });
  }

  let editing = null;
  function openMomentEditor(m) {
    editing = m;
    $("em-title").value = m.title;
    $("em-date").value = m.date;
    $("em-location").value = m.location;
    $("em-description").value = m.description;
    $("em-backdrop").checked = m.backdrop;
    $("em-result").textContent = "";
    $("edit-moment").showModal();
  }
  $("em-cancel").addEventListener("click", () => $("edit-moment").close());
  $("em-save").addEventListener("click", async () => {
    $("em-result").textContent = "saving…";
    try {
      await request("PATCH", "/moments/" + encodeURIComponent(editing.id), {
        title: $("em-title").value.trim(),
        date: $("em-date").value,
        location: $("em-location").value.trim(),
        description: $("em-description").value.trim(),
        backdrop: $("em-backdrop").checked,
      });
      $("edit-moment").close();
      await loadFeed();
    } catch (e) {
      $("em-result").textContent = "failed: " + e.message;
    }
  });

  async function deleteMoment(m, btn) {
    if (!confirm(`delete "${m.title || "untitled"}" for good? its photos and videos are removed too.`)) return;
    btn.disabled = true;
    try {
      await request("DELETE", "/moments/" + encodeURIComponent(m.id));
      await loadFeed();
    } catch (e) {
      alert("couldn't delete: " + e.message);
      btn.disabled = false;
    }
  }

  // ---------- archive: square photos ----------
  const ARCHIVE_MAX = 100; // the Worker refuses more
  const ARCHIVE_PX = 1600; // side of an uploaded archive photo
  const ARCHIVE_THUMB_PX = 512; // side of its thumbnail (what the sphere shows)
  let archivePicks = []; // { id, file, state: "processing" | "ready" | "error", error?, media? }
  let archiveBusy = false;

  const archiveCount = () => (Array.isArray(feed.archive) ? feed.archive.length : 0);

  // the biggest square from the middle of the photo, scaled down to at most `max` pixels a side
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

  async function prepareSquare(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      const heic = /hei[cf]/i.test(file.type + file.name);
      throw new Error(heic ? "HEIC isn't readable here, pick it from the phone's photo library" : "can't read this image");
    }
    const fullCanvas = drawSquare(img, ARCHIVE_PX);
    const full = await encode(fullCanvas, 0.82);
    const thumb = await encode(drawSquare(img, ARCHIVE_THUMB_PX), 0.78);
    URL.revokeObjectURL(url);
    return { w: fullCanvas.width, h: fullCanvas.height, full, thumb, thumbSrc: URL.createObjectURL(thumb) };
  }

  function addArchiveFiles(fileList) {
    const files = [...fileList].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    const room = ARCHIVE_MAX - archiveCount() - archivePicks.length;
    if (files.length > room) alert(`the archive holds ${ARCHIVE_MAX} photos: added the first ${Math.max(0, room)}`);
    files.slice(0, Math.max(0, room)).forEach((file) => {
      const pick = { id: Math.random().toString(36).slice(2), file, state: "processing" };
      prepareSquare(file)
        .then((media) => {
          pick.media = media;
          pick.state = "ready";
        })
        .catch((e) => {
          pick.state = "error";
          pick.error = e.message;
        })
        .finally(renderArchivePicks);
      archivePicks.push(pick);
    });
    renderArchivePicks();
  }

  function removeArchivePick(id) {
    const pick = archivePicks.find((p) => p.id === id);
    if (pick && pick.media) URL.revokeObjectURL(pick.media.thumbSrc);
    archivePicks = archivePicks.filter((p) => p.id !== id);
    renderArchivePicks();
  }

  function tile(src, msg, state) {
    const li = document.createElement("li");
    li.className = "pa-item is-" + state;
    if (src) {
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = src;
      li.appendChild(img);
    } else {
      const p = document.createElement("span");
      p.className = "pa-item-msg";
      p.textContent = msg;
      li.appendChild(p);
    }
    const tools = document.createElement("div");
    tools.className = "pa-item-tools";
    li.appendChild(tools);
    return { li, tools };
  }

  function toolButton(tools, label, txt, fn, cls) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = txt;
    b.title = label;
    b.setAttribute("aria-label", label);
    if (cls) b.className = cls;
    b.addEventListener("click", () => fn(b));
    tools.appendChild(b);
  }

  function renderArchivePicks() {
    const list = $("ar-items");
    list.innerHTML = "";
    archivePicks.forEach((pick) => {
      const ready = pick.state === "ready";
      const { li, tools } = tile(ready ? pick.media.thumbSrc : "", pick.state === "processing" ? "…" : pick.error, pick.state);
      toolButton(tools, "remove", "×", () => removeArchivePick(pick.id));
      list.appendChild(li);
    });
    const room = ARCHIVE_MAX - archiveCount() - archivePicks.length;
    $("ar-room").textContent = `(room for ${Math.max(0, room)} more)`;
    $("ar-drop").hidden = room <= 0;
    refreshArchiveButton();
  }

  function refreshArchiveButton() {
    const ready = archivePicks.filter((p) => p.state === "ready").length;
    const processing = archivePicks.some((p) => p.state === "processing");
    $("ar-submit").disabled = archiveBusy || processing || !ready || !connected;
    $("ar-submit").textContent = ready ? `upload ${ready}` : "upload";
    $("ar-submit").title = connected ? "" : "connect in settings first";
  }

  function renderArchiveList() {
    const list = $("ar-list");
    list.innerHTML = "";
    const photos = Array.isArray(feed.archive) ? feed.archive : [];
    $("ar-total").textContent = `(${photos.length}/${ARCHIVE_MAX})`;
    photos.forEach((p) => {
      const { li, tools } = tile(p.thumb || p.src, "", "ready");
      toolButton(tools, "delete", "×", (btn) => deleteArchivePhoto(p, btn), "pa-needs-connection");
      list.appendChild(li);
    });
    renderArchivePicks();
  }

  async function deleteArchivePhoto(p, btn) {
    if (!confirm("delete this photo from the archive for good?")) return;
    btn.disabled = true;
    try {
      await request("DELETE", "/archive/" + encodeURIComponent(p.id));
      await loadFeed();
    } catch (e) {
      alert("couldn't delete: " + e.message);
      btn.disabled = false;
    }
  }

  function archiveProgress(text, fraction) {
    $("ar-progress").hidden = false;
    $("ar-progress-text").textContent = text;
    $("ar-progress-fill").style.transform = "scaleX(" + (fraction || 0) + ")";
  }

  $("ar-file").addEventListener("change", (e) => {
    addArchiveFiles(e.target.files);
    e.target.value = "";
  });
  droppable($("ar-drop"), addArchiveFiles);

  $("ar-submit").addEventListener("click", async () => {
    const ready = archivePicks.filter((p) => p.state === "ready");
    if (!ready.length || !connected) return;
    archiveBusy = true;
    refreshArchiveButton();
    let posted = 0;
    try {
      for (const pick of ready) {
        const m = pick.media;
        const base = newKey();
        const key = base + "." + extOf(m.full);
        const thumb = base + "-t." + extOf(m.thumb);
        const total = m.full.size + m.thumb.size;
        const label = `uploading ${posted + 1} / ${ready.length}`;
        await put(key, m.full, m.full.type, (loaded) => archiveProgress(label, (posted + loaded / total) / ready.length));
        await put(thumb, m.thumb, m.thumb.type, () => {});
        await request("POST", "/archive", { key, thumb, w: m.w, h: m.h });
        posted += 1;
        removeArchivePick(pick.id);
      }
      archiveProgress(`added ${posted} ✓`, 1);
    } catch (e) {
      archiveProgress(`failed after ${posted}: ${e.message} · the rest are still here, try again`, posted / ready.length);
    } finally {
      archiveBusy = false;
      await loadFeed();
    }
  });

  // ---------- settings ----------
  const settings = $("settings");
  $("open-settings").addEventListener("click", () => {
    $("set-api").value = api;
    $("set-token").value = token;
    $("set-result").textContent = "";
    settings.showModal();
  });
  document.querySelectorAll(".pa-dialog").forEach((d) =>
    d.addEventListener("click", (e) => {
      if (e.target === d) d.close();
    })
  );

  function readSettings() {
    api = $("set-api").value.trim().replace(/\/+$/, "");
    token = $("set-token").value.trim();
  }

  $("set-test").addEventListener("click", async () => {
    readSettings();
    $("set-result").textContent = "testing…";
    try {
      await request("GET", "/me");
      $("set-result").textContent = "works ✓";
    } catch (e) {
      $("set-result").textContent = "failed: " + e.message;
    }
  });
  $("set-save").addEventListener("click", () => {
    readSettings();
    localStorage.setItem(LS_API, api);
    localStorage.setItem(LS_TOKEN, token);
    settings.close();
    checkConnection();
  });
  $("set-forget").addEventListener("click", () => {
    localStorage.removeItem(LS_API);
    localStorage.removeItem(LS_TOKEN);
    api = (cfg.api || "").replace(/\/+$/, "");
    token = "";
    settings.close();
    checkConnection();
  });

  renderCover();
  renderItems();
  checkConnection();
})();
