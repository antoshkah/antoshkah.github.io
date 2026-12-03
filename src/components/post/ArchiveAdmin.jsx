// archive on the admin page: the same sphere people see (React Bits InfiniteMenu). spin it to bring a photo to the
// front; that one can be deleted. adding goes through the bar's + ("add to archive"), which opens ArchiveAdd: pick
// photos, see them cropped to squares, upload.
import { useEffect, useMemo, useRef, useState } from "react";
import InfiniteMenu from "../react-bits/InfiniteMenu.jsx";
import { extOf, isImage, prepareSquare, release } from "./media.js";
import { newKey, put, request } from "./admin-api.js";

const ARCHIVE_MAX = 100; // the api refuses more

export default function ArchiveAdmin({ photos, theme, narrow, conn, connected, reload, onAdd }) {
  const items = useMemo(() => photos.map((p) => ({ image: p.thumb || p.src, title: "", description: "" })), [photos]);
  const [busy, setBusy] = useState(false);

  if (!photos.length) {
    return (
      <div className="pa-empty">
        <p>the archive is empty.</p>
        <button type="button" className="pa-btn" onClick={onAdd}>
          add photos
        </button>
      </div>
    );
  }

  const del = async (index) => {
    const p = photos[index];
    if (!p || busy || !confirm("delete this photo from the archive for good?")) return;
    setBusy(true);
    try {
      await request(conn, "DELETE", "/archive/" + encodeURIComponent(p.id));
      await reload();
    } catch (e) {
      alert("couldn't delete: " + e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fa-archive">
      <InfiniteMenu
        items={items}
        count={Math.max(60, Math.min(180, photos.length * 2))}
        zoom={narrow ? 1.05 : 1.65}
        theme={theme}
        grayscale={false}
        dim={0.35}
        autoplay={0}
        renderInfo={(_, index, moving) => (
          <div className="fa-archive-info" data-moving={moving ? "" : undefined}>
            <span className="fa-archive-count">
              {String(index + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}
              {" · "}
              {ARCHIVE_MAX - photos.length} free
            </span>
            {connected && (
              <button type="button" className="pa-pill pa-archive-delete" onClick={() => del(index)} disabled={busy || moving}>
                delete this photo
              </button>
            )}
          </div>
        )}
      />
    </div>
  );
}

// the "add to archive" sheet
export function ArchiveAdd({ conn, connected, count, reload, onClose }) {
  const dlg = useRef(null);
  const [picks, setPicks] = useState([]); // { id, state: "processing" | "ready" | "error", error?, media? }
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", fraction: null });
  const [over, setOver] = useState(false);
  const picksRef = useRef(picks);
  picksRef.current = picks;

  useEffect(() => {
    dlg.current.showModal();
    return () => picksRef.current.forEach((p) => release(p.media));
  }, []);

  const room = ARCHIVE_MAX - count - picks.length;

  const addFiles = (fileList) => {
    const files = [...fileList].filter(isImage);
    if (files.length > room) alert(`the archive holds ${ARCHIVE_MAX} photos: added the first ${Math.max(0, room)}`);
    const added = files.slice(0, Math.max(0, room)).map((file) => {
      const pick = { id: Math.random().toString(36).slice(2), state: "processing" };
      const update = (patch) => setPicks((list) => list.map((p) => (p.id === pick.id ? { ...p, ...patch } : p)));
      prepareSquare(file)
        .then((media) => update({ state: "ready", media }))
        .catch((e) => update({ state: "error", error: e.message }));
      return pick;
    });
    setPicks((list) => list.concat(added));
  };

  const remove = (id) => {
    const gone = picks.find((p) => p.id === id);
    if (gone) release(gone.media);
    setPicks((list) => list.filter((p) => p.id !== id));
  };

  const ready = picks.filter((p) => p.state === "ready");
  const processing = picks.some((p) => p.state === "processing");

  const close = () => {
    if (busy) return;
    if (ready.length && !confirm("close without uploading? the picked photos are dropped.")) return;
    onClose();
  };

  const upload = async () => {
    if (!ready.length || !connected || busy) return;
    setBusy(true);
    let posted = 0;
    try {
      for (const pick of ready) {
        const m = pick.media;
        const base = newKey();
        const key = base + "." + extOf(m.full);
        const thumb = base + "-t." + extOf(m.thumb);
        const total = m.full.size + m.thumb.size;
        const label = `uploading ${posted + 1} / ${ready.length}`;
        await put(conn, key, m.full, m.full.type, (loaded) =>
          setStatus({ text: label, fraction: (posted + loaded / total) / ready.length })
        );
        await put(conn, thumb, m.thumb, m.thumb.type);
        await request(conn, "POST", "/archive", { key, thumb, w: m.w, h: m.h });
        posted += 1;
        release(m);
        setPicks((list) => list.filter((p) => p.id !== pick.id));
      }
      setStatus({ text: `added ${posted} ✓`, fraction: 1 });
      await reload();
      onClose();
    } catch (e) {
      setStatus({ text: `failed after ${posted}: ${e.message} · the rest are still here, try again`, fraction: posted / ready.length });
      await reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dlg}
      className="pa-dialog pa-sheet"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === dlg.current && close()}
    >
      <div className="pa-form">
        <h2 className="pa-subtitle">add to the archive</h2>
        {room > 0 ? (
          <label
            className={"pa-drop pa-drop-small" + (over ? " is-over" : "")}
            onDragEnter={(e) => (e.preventDefault(), setOver(true))}
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              addFiles(e.dataTransfer.files);
            }}
          >
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <span>+ pick photos</span>
            <small>room for {room} more</small>
          </label>
        ) : (
          <p className="pa-hint">the archive is full ({ARCHIVE_MAX} photos): delete some first.</p>
        )}
        <p className="pa-hint">every photo is cropped to a square from its middle, as shown. resized and location data removed on this device.</p>
        <ul className="pa-items">
          {picks.map((p) => (
            <li key={p.id} className={"pa-item is-" + p.state}>
              {p.state === "ready" ? <img src={p.media.thumbSrc} alt="" /> : <span className="pa-item-msg">{p.state === "processing" ? "…" : p.error}</span>}
              <div className="pa-item-tools">
                <button type="button" title="remove" aria-label="remove" onClick={() => remove(p.id)} disabled={busy}>
                  ×
                </button>
              </div>
            </li>
          ))}
        </ul>
        {status.text && (
          <div className="pa-progress">
            {status.fraction != null && (
              <div className="pa-progress-bar">
                <i style={{ transform: `scaleX(${status.fraction})` }} />
              </div>
            )}
            <p>{status.text}</p>
          </div>
        )}
        <div className="pa-actions">
          <button type="button" className="pa-btn" onClick={close} disabled={busy}>
            cancel
          </button>
          <button type="button" className="pa-btn pa-btn-main" onClick={upload} disabled={!connected || busy || processing || !ready.length}>
            {!connected ? "connect to upload" : ready.length ? `upload ${ready.length}` : "upload"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
