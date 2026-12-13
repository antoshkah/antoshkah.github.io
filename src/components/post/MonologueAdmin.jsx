// /post's monologue: the feed's folders and entries (feed/Monologue.jsx) with what editing needs. on the folders, the
// corner button makes a new folder; inside one, it starts a new entry, "edit folder" (under the folder's name) renames
// or deletes the folder, and tapping an entry opens it in its editor (EntryEditor.jsx).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Monologue, { resolve } from "../feed/Monologue.jsx";
import { request } from "./admin-api.js";
import CornerButton from "./CornerButton.jsx";
import EntryEditor from "./EntryEditor.jsx";
import { NewEntryIcon, NewFolderIcon } from "./icons.jsx";

const entries = (n) => n + (n === 1 ? " entry" : " entries");

// a folder's name, in a popup: a new folder, or one to rename (which can also be deleted from here)
function FolderDialog({ conn, folder, onClose, onSaved, onDeleted }) {
  const dlg = useRef(null);
  const [name, setName] = useState(folder ? folder.name : "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    dlg.current.showModal();
  }, []);

  const canSave = !busy && !!name.trim() && (!folder || name.trim() !== folder.name);

  const save = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setStatus("saving…");
    const body = { name: name.trim() };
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
    const n = folder.entries.length;
    if (busy || !confirm(n ? `delete "${folder.name}" and its ${entries(n)}?` : `delete "${folder.name}"?`)) return;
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
        <h2 className="pa-subtitle">{folder ? "folder" : "new folder"}</h2>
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
  const [folderDialog, setFolderDialog] = useState(null); // "new", or the folder being changed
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
          <button type="button" className="pa-btn pa-btn-small" onClick={() => setFolderDialog(f)}>
            edit folder
          </button>
        )}
      />

      {folder ? (
        <CornerButton label="new entry" theme={theme} onClick={() => setEditing({ entry: null, folder })}>
          <NewEntryIcon />
        </CornerButton>
      ) : (
        <CornerButton label="new folder" theme={theme} onClick={() => setFolderDialog("new")}>
          <NewFolderIcon />
        </CornerButton>
      )}

      {folderDialog && (
        <FolderDialog
          conn={conn}
          folder={folderDialog === "new" ? null : folderDialog}
          onClose={() => setFolderDialog(null)}
          onSaved={async (id) => {
            await reload();
            setFolderDialog(null);
            go(id); // a new folder opens, ready for its first entry
          }}
          onDeleted={async () => {
            await reload();
            setFolderDialog(null);
            go(null);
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
