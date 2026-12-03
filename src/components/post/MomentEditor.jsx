// one moment, as its page looks on /feed (feed.css's mo-* styles), but everything on it is editable in place:
// the title over the cover, the date, the location, the description, the blurred-background option, and the
// photos (add, remove, reorder, swap one with the cover, change the cover).
// with no moment given it starts empty, for a new one. saving uploads any new files first, then saves the moment;
// files a moment no longer uses are deleted by the api.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isMedia, MAX_VIDEO_MB, prepareMedia, release } from "./media.js";
import { plan, request, uploadAll } from "./admin-api.js";

const MAX_MEDIA = 9; // the cover + 8 more (the api refuses more)

const uid = () => Math.random().toString(36).slice(2);

// what an item shows: a saved one has the feed's addresses, a new one the previews made on this device
function look(item, large) {
  if (item.existing) {
    const x = item.existing;
    if (x.kind === "video") return { video: !x.poster, src: x.poster || x.src, kind: "video" };
    return { src: large ? x.src : x.thumb || x.src, kind: "image" };
  }
  const m = item.media;
  if (m.kind === "video") return { video: !m.posterSrc, src: m.posterSrc || m.src, kind: "video" };
  return { src: large ? m.src : m.thumbSrc, kind: "image" };
}

const sizeOf = (item) => (item.existing ? item.existing : item.media) || {};

function MediaView({ item, large }) {
  if (item.state === "processing") {
    return <span className="pe-msg">{item.progress != null ? `compressing ${Math.floor(item.progress * 100)}%` : "…"}</span>;
  }
  if (item.state === "error") return <span className="pe-msg pe-msg-error">{item.error}</span>;
  const v = look(item, large);
  return v.video ? <video src={v.src + "#t=0.5"} muted playsInline preload="metadata" /> : <img src={v.src} alt="" />;
}

function PinIcon() {
  return (
    <svg className="fd-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}

// a textarea that grows with its text, styled by its class to look like the text it edits
function AutoText({ value, onChange, className, ...rest }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [value]);
  useEffect(() => {
    const el = ref.current;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    };
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return <textarea ref={ref} rows={1} className={"pe-text " + className} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

// a hidden file input inside a label: the label is the button
function FilePick({ className, multiple, onFiles, children, label }) {
  return (
    <label className={className} aria-label={label}>
      <input
        type="file"
        accept="image/*,video/*"
        multiple={multiple}
        hidden
        onChange={(e) => {
          onFiles([...e.target.files].filter(isMedia));
          e.target.value = "";
        }}
      />
      {children}
    </label>
  );
}

export default function MomentEditor({ moment, conn, connected, onClose, onSaved }) {
  const isNew = !moment;
  const [fields, setFields] = useState(() => ({
    title: moment ? moment.title : "",
    date: moment ? moment.date : window.Feed.today(),
    location: moment ? moment.location : "",
    description: moment ? moment.description : "",
    backdrop: moment ? moment.backdrop : false,
  }));
  // index 0 is the cover
  const [items, setItems] = useState(() => (moment ? moment.media.map((x) => ({ id: uid(), state: "ready", existing: x })) : []));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", fraction: null });
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const viewRef = useRef(null);

  const set = (k) => (v) => {
    setFields((f) => ({ ...f, [k]: v }));
    setDirty(true);
  };

  const change = (fn) => {
    setItems(fn);
    setDirty(true);
  };

  // free the previews when the editor closes
  useEffect(() => () => itemsRef.current.forEach((it) => release(it.media)), []);

  // starts preparing a file; the item updates itself when it's ready (or failed)
  const pick = (file) => {
    const item = { id: uid(), state: "processing" };
    const update = (patch) => setItems((list) => list.map((it) => (it.id === item.id ? { ...it, ...patch } : it)));
    prepareMedia(file, (p) => update({ progress: p }))
      .then((media) => update({ state: "ready", media }))
      .catch((e) => update({ state: "error", error: e.message }));
    return item;
  };

  const addFiles = (files) => {
    const room = MAX_MEDIA - items.length;
    if (files.length > room) alert(`a moment holds a cover and ${MAX_MEDIA - 1} more: added the first ${Math.max(0, room)}`);
    const picked = files.slice(0, Math.max(0, room)).map(pick);
    if (picked.length) change((list) => list.concat(picked));
  };

  const setCover = (files) => {
    if (!files.length) return;
    const first = pick(files[0]);
    if (items[0]) release(items[0].media); // the old cover is replaced (a saved one is deleted on save)
    change((list) => [first].concat(list.slice(1)));
    if (files.length > 1) addFiles(files.slice(1));
  };

  const remove = (id) => {
    const gone = items.find((it) => it.id === id);
    if (gone) release(gone.media);
    change((list) => list.filter((it) => it.id !== id));
  };

  const move = (id, dir) =>
    change((list) => {
      const i = list.findIndex((it) => it.id === id);
      const j = i + dir;
      if (i < 1 || j < 1 || j >= list.length) return list; // the cover moves only by "make cover"
      const next = list.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const makeCover = (id) =>
    change((list) => {
      const i = list.findIndex((it) => it.id === id);
      if (i < 1) return list;
      const next = list.slice();
      [next[0], next[i]] = [next[i], next[0]];
      return next;
    });

  const close = () => {
    if (busy) return;
    if (dirty && !confirm("leave without saving? the changes are lost.")) return;
    onClose();
  };

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    viewRef.current && viewRef.current.focus({ preventScroll: true });
  }, []);

  const cover = items[0];
  const photos = items.slice(1);
  const processing = items.some((it) => it.state === "processing");
  const coverReady = cover && cover.state === "ready";
  const canSave = connected && !busy && !processing && coverReady && (isNew || dirty);

  const save = async () => {
    if (!canSave) return;
    if (!fields.title.trim()) {
      setStatus({ text: "give it a title first: it goes on the cover", fraction: null });
      return;
    }
    setBusy(true);
    try {
      const files = [];
      const media = items
        .filter((it) => it.state === "ready")
        .map((it) => {
          if (it.existing) return { key: it.existing.key }; // already uploaded: the api keeps what it has for it
          const p = plan(it.media);
          files.push(...p.files);
          return p.entry;
        });
      if (files.length) await uploadAll(conn, files, (text, fraction) => setStatus({ text, fraction }));
      setStatus({ text: "saving…", fraction: 1 });
      const body = {
        title: fields.title.trim(),
        date: fields.date || window.Feed.today(),
        location: fields.location.trim(),
        description: fields.description.trim(),
        backdrop: fields.backdrop,
        media,
      };
      if (isNew) await request(conn, "POST", "/moments", body);
      else await request(conn, "PATCH", "/moments/" + encodeURIComponent(moment.id), body);
      setDirty(false);
      await onSaved();
    } catch (e) {
      setStatus({ text: "failed: " + e.message + " · nothing was changed, try again", fraction: null });
      setBusy(false);
    }
  };

  const del = async () => {
    if (busy || !confirm(`delete "${moment.title || "untitled"}" for good? its photos and videos are removed too.`)) return;
    setBusy(true);
    setStatus({ text: "deleting…", fraction: null });
    try {
      await request(conn, "DELETE", "/moments/" + encodeURIComponent(moment.id));
      await onSaved();
    } catch (e) {
      setStatus({ text: "couldn't delete: " + e.message, fraction: null });
      setBusy(false);
    }
  };

  const title = (
    <AutoText
      className={fields.backdrop ? "mo-plain-title" : "mo-title"}
      value={fields.title}
      onChange={set("title")}
      placeholder="title"
      maxLength={120}
      aria-label="title"
    />
  );

  const coverChange = (
    <FilePick className="pe-chip" onFiles={setCover} label="change the cover">
      change cover
    </FilePick>
  );

  let saveLabel = isNew ? "post" : "save";
  if (!connected) saveLabel = "connect to save";

  return (
    <div
      ref={viewRef}
      tabIndex={-1}
      className={"pe mo-view" + (fields.backdrop && coverReady ? " has-backdrop" : "")}
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? "new moment" : "edit " + (moment.title || "moment")}
    >
      {fields.backdrop && coverReady && (
        <div className="mo-backdrop" aria-hidden="true">
          <img src={look(cover).src} alt="" />
        </div>
      )}

      <article className="mo-page">
        {!cover ? (
          <FilePick className="mo-cover pe-cover-pick" multiple onFiles={setCover} label="pick the cover">
            <span className="pe-plus" aria-hidden="true">+</span>
            <span>pick the cover photo or video</span>
            <small>shown 16:9 on the feed. photos are resized and their location data removed on this device</small>
          </FilePick>
        ) : fields.backdrop ? (
          <header className="mo-plain-head pe-plain-head">
            <div className="pe-cover-mini">
              <span className="pe-cover-thumb">
                <MediaView item={cover} />
              </span>
              <span className="pe-cover-note">the cover is the blurred background</span>
              {coverChange}
            </div>
            {title}
          </header>
        ) : (
          <div className="mo-cover mo-hero pe-hero">
            <MediaView item={cover} large />
            <div className="mo-over pe-over">{title}</div>
            {coverChange}
          </div>
        )}

        <div className="mo-body">
          <div className="mo-meta pe-meta">
            <input className="pe-date" type="date" value={fields.date} onChange={(e) => set("date")(e.target.value)} aria-label="date" />
            <label className="mo-location pe-location">
              <PinIcon />
              <input
                type="text"
                value={fields.location}
                onChange={(e) => set("location")(e.target.value)}
                placeholder="add a location"
                maxLength={80}
                aria-label="location"
              />
            </label>
          </div>

          <AutoText
            className="mo-desc pe-desc"
            value={fields.description}
            onChange={set("description")}
            placeholder="add a description…"
            maxLength={2200}
            aria-label="description"
          />

          <label className="pa-check pe-check">
            <input type="checkbox" checked={fields.backdrop} onChange={(e) => set("backdrop")(e.target.checked)} />
            <span>use the cover, blurred, as the page's background</span>
          </label>

          <div className="mo-gallery pe-gallery">
            {photos.map((it, k) => {
              const s = sizeOf(it);
              return (
                <div
                  key={it.id}
                  className={"mo-shot pe-shot is-" + it.state}
                  style={s.w && s.h && it.state === "ready" ? { aspectRatio: s.w + " / " + s.h } : undefined}
                >
                  <MediaView item={it} />
                  <div className="pa-item-tools pe-tools">
                    <button type="button" title="move earlier" aria-label="move earlier" hidden={k === 0} onClick={() => move(it.id, -1)}>
                      ‹
                    </button>
                    <button type="button" title="make this the cover" aria-label="make this the cover" hidden={it.state !== "ready"} onClick={() => makeCover(it.id)}>
                      ★
                    </button>
                    <button type="button" title="remove" aria-label="remove" onClick={() => remove(it.id)}>
                      ×
                    </button>
                    <button type="button" title="move later" aria-label="move later" hidden={k === photos.length - 1} onClick={() => move(it.id, 1)}>
                      ›
                    </button>
                  </div>
                </div>
              );
            })}
            {cover && items.length < MAX_MEDIA && (
              <FilePick className="mo-shot pe-add" multiple onFiles={addFiles} label="add photos or videos">
                <span className="pe-plus" aria-hidden="true">+</span>
                <span>add photos or videos</span>
                <small>
                  {items.length - 1} / {MAX_MEDIA - 1} · videos up to {MAX_VIDEO_MB} MB
                </small>
              </FilePick>
            )}
          </div>
        </div>
      </article>

      <div className="pe-bar">
        <button type="button" className="pa-btn" onClick={close} disabled={busy}>
          {dirty || isNew ? "cancel" : "close"}
        </button>
        {!isNew && connected && (
          <button type="button" className="pa-btn pe-delete" onClick={del} disabled={busy}>
            delete
          </button>
        )}
        <span className="pe-status" role="status">
          {status.text}
          {status.fraction != null && (
            <span className="pa-progress-bar">
              <i style={{ transform: `scaleX(${status.fraction})` }} />
            </span>
          )}
        </span>
        <button type="button" className="pa-btn pa-btn-main" onClick={save} disabled={!canSave}>
          {saveLabel}
        </button>
      </div>
    </div>
  );
}
