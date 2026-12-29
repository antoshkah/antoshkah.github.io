// one monologue entry, as its page looks on /feed (feed-app.css fa-mono-*, left-aligned), but editable in place:
// which folder it's in, the title, the one sentence description and the text, in the serif like on the feed. the
// text is markdown (feed/markdown.jsx): "preview" in the bar shows it formatted, as the feed will, and "edit" goes
// back to the field. with no entry
// given it starts empty, for a new one in the folder given. an existing entry's text is fetched first (the feed lists
// entries without it), and it can't be saved before that has arrived, so a save never wipes it.
import { useEffect, useRef, useState } from "react";
import { getEntry, request } from "./admin-api.js";
import { AutoText } from "./MomentEditor.jsx";
import { allFolders } from "../feed/Monologue.jsx";
import Markdown from "../feed/markdown.jsx";

const MAX_BODY = 100000; // the api keeps this much of an entry's text

// the title and the description are single lines: enter moves on to the next field instead of breaking the line
const nextOnEnter = (next) => (e) => {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const field = next.current && next.current.querySelector("textarea");
  if (field) field.focus();
};

export default function EntryEditor({ conn, entry, folder, folders, onClose, onSaved }) {
  const isNew = !entry;
  const [fields, setFields] = useState({
    folder: folder.id,
    title: entry ? entry.title : "",
    description: entry ? entry.description : "",
    body: isNew ? "" : null, // null until it's fetched
  });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(isNew ? "" : "loading the text…");
  const [preview, setPreview] = useState(false); // the text shown formatted instead of in its field
  const viewRef = useRef(null);
  const descRef = useRef(null);
  const bodyRef = useRef(null);

  const set = (key) => (value) => {
    setFields((f) => ({ ...f, [key]: value }));
    setDirty(true);
  };

  useEffect(() => {
    if (isNew) return;
    let live = true;
    getEntry(conn, entry.id).then(
      (r) => {
        if (!live) return;
        setFields((f) => ({ ...f, body: r.body || "" }));
        setStatus("");
      },
      (e) => live && setStatus("couldn't load the text: " + e.message)
    );
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    if (busy) return;
    if (dirty && !confirm("leave without saving?")) return;
    onClose();
  };

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // a new entry starts in its title; an existing one just takes the focus, so the keyboard doesn't pop up on phones
  useEffect(() => {
    if (isNew) viewRef.current.querySelector("textarea").focus({ preventScroll: true });
    else viewRef.current.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const canSave = !busy && fields.body != null && !!fields.title.trim() && (isNew || dirty);

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    setStatus("saving…");
    const body = {
      folder: fields.folder,
      title: fields.title.trim(),
      description: fields.description.trim(),
      body: fields.body,
    };
    try {
      if (isNew) await request(conn, "POST", "/monologue/entries", body);
      else await request(conn, "PATCH", "/monologue/entries/" + encodeURIComponent(entry.id), body);
      setDirty(false);
      await onSaved(fields.folder);
    } catch (e) {
      setStatus("failed: " + e.message);
      setBusy(false);
    }
  };

  const del = async () => {
    if (busy || !confirm("delete this entry?")) return;
    setBusy(true);
    setStatus("deleting…");
    try {
      await request(conn, "DELETE", "/monologue/entries/" + encodeURIComponent(entry.id));
      await onSaved(null);
    } catch (e) {
      setStatus("failed: " + e.message);
      setBusy(false);
    }
  };

  return (
    <div
      ref={viewRef}
      tabIndex={-1}
      className="pe mo-view pe-mono"
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? "new entry" : "edit " + entry.title}
    >
      <article className="fa-mono-read pe-mono-page">
        {/* the folder it's in, to move it: a dropdown of every folder, subfolders named by their trail
            ("ideas / small ones") */}
        <label className="pe-mono-folder">
          <select value={fields.folder} onChange={(e) => set("folder")(e.target.value)} aria-label="folder" disabled={busy}>
            {allFolders(folders).map(({ folder: f, name }) => (
              <option key={f.id} value={f.id}>
                {name}
              </option>
            ))}
          </select>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </label>

        <AutoText
          className="fa-mono-title"
          value={fields.title}
          onChange={(v) => set("title")(v.replace(/\s*\n\s*/g, " "))}
          onKeyDown={nextOnEnter(descRef)}
          placeholder="title"
          maxLength={120}
          aria-label="title"
          enterKeyHint="next"
        />
        <div ref={descRef}>
          <AutoText
            className="fa-mono-desc"
            value={fields.description}
            onChange={(v) => set("description")(v.replace(/\s*\n\s*/g, " "))}
            onKeyDown={nextOnEnter(bodyRef)}
            placeholder="one sentence about it"
            maxLength={200}
            aria-label="description, one sentence"
            enterKeyHint="next"
          />
        </div>

        <div className="fa-mono-body" ref={bodyRef}>
          {fields.body == null ? (
            <p className="fa-mono-note">{status}</p>
          ) : preview ? (
            fields.body.trim() ? (
              <Markdown className="fa-mono-text" text={fields.body} />
            ) : (
              <p className="fa-mono-note">nothing written yet.</p>
            )
          ) : (
            <AutoText
              className="pe-mono-text"
              value={fields.body}
              onChange={set("body")}
              placeholder={"write… markdown works: # a heading, **bold**, *italic*, - a list, > a quote"}
              maxLength={MAX_BODY}
              aria-label="text, in markdown"
            />
          )}
        </div>
      </article>

      <div className="pe-bar">
        <button type="button" className="pa-btn" onClick={close} disabled={busy}>
          {dirty || isNew ? "cancel" : "close"}
        </button>
        {!isNew && (
          <button type="button" className="pa-btn pe-delete" onClick={del} disabled={busy}>
            delete
          </button>
        )}
        <button
          type="button"
          className="pa-btn"
          onClick={() => setPreview((p) => !p)}
          disabled={fields.body == null}
          aria-pressed={preview}
        >
          {preview ? "edit" : "preview"}
        </button>
        <span className="pe-status" role="status">
          {fields.body == null ? "" : status}
        </span>
        <button type="button" className="pa-btn pa-btn-main" onClick={save} disabled={!canSave}>
          {isNew ? "post" : "save"}
        </button>
      </div>
    </div>
  );
}
