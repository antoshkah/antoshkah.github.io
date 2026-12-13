// /post's monologue: the feed's folders and entries (feed/Monologue.jsx) with what editing needs. on the top list,
// the corner button makes a new folder; inside one, it starts a new entry, and under the folder's name "new folder"
// makes a folder inside it and "edit folder" renames it, moves it into another folder (or to the top) or deletes it
// with everything in it. tapping an entry opens it in its editor (EntryEditor.jsx).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Monologue, { allFolders, resolve } from "../feed/Monologue.jsx";
import { request } from "./admin-api.js";
import CornerButton from "./CornerButton.jsx";
import EntryEditor from "./EntryEditor.jsx";
import { NewEntryIcon, NewFolderIcon } from "./icons.jsx";

const counted = (n, one, many) => n + " " + (n === 1 ? one : many);

// a folder and every folder inside it, all the way down
const within = (f) => [f, ...f.folders.flatMap(within)];

// a folder in a popup: a new one (at the top, or inside the folder given as parent), or one to change: its name and
// the folder it's in (a dropdown of every other folder, never itself or one inside it). it can be deleted from here
function FolderDialog({ conn, folder, parent, folders, onClose, onSaved, onDeleted }) {
  const dlg = useRef(null);
  const [name, setName] = useState(folder ? folder.name : "");
  const [into, setInto] = useState(folder ? folder.parent || "" : ""); // "" = the top
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    dlg.current.showModal();
  }, []);

  // where it can go: the top, or any folder outside it
  const mine = folder ? new Set(within(folder).map((f) => f.id)) : new Set();
  const places = allFolders(folders).filter(({ folder: f }) => !mine.has(f.id));

  const changed = !folder || name.trim() !== folder.name || into !== (folder.parent || "");
  const canSave = !busy && !!name.trim() && changed;

  const save = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setStatus("saving…");
    const body = { name: name.trim() };
    if (folder) body.parent = into || null;
    else if (parent) body.parent = parent.id;
    try {
      const r = folder
        ? await request(conn, "PATCH", "/monologue/folders/" + encodeURIComponent(folder.id), body)
        : await request(conn, "POST", "/monologue/folders", body);
      await onSaved(folder ? folder.id : r.id);
    } catch (err) {
      setStatus("failed: " + err.message);
      setBusy(false);
    }
  };

  const del = async () => {
    // what goes with it: its subfolders, and the entries in it and in them
    const all = within(folder);
    const subs = all.length - 1;
    const n = all.reduce((sum, f) => sum + f.entries.length, 0);
    const also = [subs && counted(subs, "folder", "folders"), n && counted(n, "entry", "entries")].filter(Boolean);
    const question = also.length
      ? `delete "${folder.name}" and the ${also.join(" and ")} in it?`
      : `delete "${folder.name}"?`;
    if (busy || !confirm(question)) return;
    setBusy(true);
    setStatus("deleting…");
    try {
      await request(conn, "DELETE", "/monologue/folders/" + encodeURIComponent(folder.id));
      await onDeleted();
    } catch (err) {
      setStatus("failed: " + err.message);
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dlg}
      className="pa-dialog pa-folder-dialog"
      aria-label={folder ? "edit folder" : "new folder"}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => e.target === dlg.current && !busy && onClose()}
    >
      <form className="pa-folder-form" onSubmit={save}>
        <h2 className="pa-subtitle">{folder ? "folder" : parent ? "new folder in " + parent.name : "new folder"}</h2>
        <input
          className="pa-folder-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="name"
          aria-label="folder name"
          autoFocus={!folder}
          autoComplete="off"
          disabled={busy}
        />
        {/* changing a folder: the folder it's in, to move it (the same dropdown as an entry's) */}
        {folder && (
          <label className="pe-mono-folder pa-folder-place">
            <select value={into} onChange={(e) => setInto(e.target.value)} aria-label="in folder" disabled={busy}>
              <option value="">at the top</option>
              {places.map(({ folder: f, name: trail }) => (
                <option key={f.id} value={f.id}>
                  in {trail}
                </option>
              ))}
            </select>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </label>
        )}
        <p className="pa-hint" role="status">
          {status}
        </p>
        <div className="pa-folder-actions">
          {folder && (
            <button type="button" className="pa-btn pe-delete" onClick={del} disabled={busy}>
              delete
            </button>
          )}
          <button type="button" className="pa-btn" onClick={onClose} disabled={busy}>
            cancel
          </button>
          <button type="submit" className="pa-btn pa-btn-main" disabled={!canSave}>
            {folder ? "save" : "add"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function MonologueAdmin({ conn, reload, folders, path, theme }) {
  const { folder } = resolve(folders, path);
  const [folderDialog, setFolderDialog] = useState(null); // { folder } to change one, { parent } for a new one
  const [editing, setEditing] = useState(null); // { entry (null for a new one), folder }

  const go = (folderId) => {
    location.hash = folderId ? "monologue/" + encodeURIComponent(folderId) : "monologue";
  };

  return (
    <>
      <Monologue
        folders={folders}
        path={path}
        onEntry={(entry, f) => setEditing({ entry, folder: f })}
        folderTools={(f) => (
          <>
            <button type="button" className="pa-btn pa-btn-small" onClick={() => setFolderDialog({ parent: f })}>
              new folder
            </button>
            <button type="button" className="pa-btn pa-btn-small" onClick={() => setFolderDialog({ folder: f })}>
              edit folder
            </button>
          </>
        )}
      />

      {folder ? (
        <CornerButton label="new entry" theme={theme} onClick={() => setEditing({ entry: null, folder })}>
          <NewEntryIcon />
        </CornerButton>
      ) : (
        <CornerButton label="new folder" theme={theme} onClick={() => setFolderDialog({ parent: null })}>
          <NewFolderIcon />
        </CornerButton>
      )}

      {folderDialog && (
        <FolderDialog
          conn={conn}
          folder={folderDialog.folder || null}
          parent={folderDialog.parent || null}
          folders={folders}
          onClose={() => setFolderDialog(null)}
          onSaved={async (id) => {
            await reload();
            setFolderDialog(null);
            go(id); // a new folder opens, ready for its first entry
          }}
          onDeleted={async () => {
            await reload();
            const up = folderDialog.folder.parent; // back to the folder it was in, or the top
            setFolderDialog(null);
            go(up);
          }}
        />
      )}

      {/* the editor covers the whole page, so it's drawn outside the section (whose fade-in would keep it under the
          nav), like a moment's editor */}
      {editing &&
        createPortal(
          <EntryEditor
            conn={conn}
            entry={editing.entry}
            folder={editing.folder}
            folders={folders}
            onClose={() => setEditing(null)}
            onSaved={async (folderId) => {
              await reload();
              setEditing(null);
              if (folderId) go(folderId); // moved to another folder: follow it there
            }}
          />,
          document.body
        )}
    </>
  );
}
