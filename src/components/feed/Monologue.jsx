// monologue: writing, kept in folders, everything centred. the section opens on the top folders, drawn like a
// desktop's: a folder icon with its name under it. tapping one shows what's in it: its subfolders first (folders can
// sit inside folders, as deep as wanted), then its entries, newest first, each a text file icon with its title and
// one sentence description under it; tapping an entry opens it as a page to read.
// inside a folder or an entry, the way back up is the feed's exit button, which turns into a back button there
// (wayUp, used by FeedApp and PostApp): an entry goes up to its folder, a folder to the one it's in, or to the top.
// the writing (entries' titles, descriptions and text) is in the site's serif (--font-serif), everything else in its
// usual font.
// every view has its own address (#monologue, #monologue/<folder>, #monologue/<folder>/<entry>: a folder is named by
// its own id however deep it is, so moving it doesn't break its links), and the browser's back button works. an
// entry's text isn't in /feed: it's fetched when the entry is opened (loadEntry) and kept for the visit.
// /post shows the same lists with its edit controls passed in (onEntry, folderTools): there an entry opens in its
// editor instead of the reading page.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Placeholder from "./Placeholder.jsx";

// /feed's monologue, checked and put together as a tree: the top folders, each
// { id, name, parent, folders, entries: [{ id, title, description, created_at, body? }] } with its subfolders in
// `folders`. the api sends one flat list, each folder naming the one it's in (parent); a folder whose parent is gone,
// or that would end up inside itself, goes to the top
export function foldersFrom(raw) {
  const list = (raw && Array.isArray(raw.folders) ? raw.folders : []).filter((f) => f && f.id && f.name);
  const byId = new Map();
  for (const f of list) {
    byId.set(String(f.id), {
      id: String(f.id),
      name: String(f.name),
      parent: f.parent ? String(f.parent) : null,
      folders: [],
      entries: (Array.isArray(f.entries) ? f.entries : []).filter((e) => e && e.id && e.title),
    });
  }
  for (const node of byId.values()) {
    const seen = new Set([node.id]);
    for (let p = node.parent; p; p = byId.get(p).parent) {
      if (!byId.has(p) || seen.has(p)) {
        node.parent = null;
        break;
      }
      seen.add(p);
    }
  }
  const top = [];
  for (const node of byId.values()) (node.parent ? byId.get(node.parent).folders : top).push(node);
  return top;
}

// a folder anywhere in the tree, by its id (null if there's none)
function findFolder(folders, id) {
  if (!id) return null;
  for (const f of folders) {
    if (f.id === id) return f;
    const inside = findFolder(f.folders, id);
    if (inside) return inside;
  }
  return null;
}

// every folder, each followed by its subfolders, with its trail of names ("ideas / small ones"): for /post's folder
// pickers
export function allFolders(folders, trail = "") {
  return folders.flatMap((f) => {
    const name = trail ? trail + " / " + f.name : f.name;
    return [{ folder: f, name }, ...allFolders(f.folders, name)];
  });
}

// what an address after #monologue/ points at ("<folder>" or "<folder>/<entry>"); either can be null
export function resolve(folders, path) {
  const [folderId, entryId] = (path || "").split("/");
  const folder = findFolder(folders, folderId);
  const entry = (folder && entryId && folder.entries.find((e) => e.id === entryId)) || null;
  return { folder, entry };
}

// "#monologue", "#monologue/<folder>" or "#monologue/<folder>/<entry>", from a path like resolve() takes
const href = (path) => "#monologue" + (path ? "/" + path.split("/").map(encodeURIComponent).join("/") : "");

// where each view was opened from by a tap here: going up to it steps back through the browser's history instead of
// adding to it. a view opened straight from its address goes up by replacing that address. kept for the page's
// visit, outside the component, because the way up is the feed's exit button, which lives outside it
const openedFrom = new Map();

// the way up from what an address shows: an entry to its folder, a folder to the one it's in (or the top list). for
// the exit button, which turns into a back button inside a folder or an entry: { label, href, go }, or null on the
// top list. `reads` is false on /post, where an entry opens in its editor, so the address never shows one
export function wayUp(folders, path, reads = true) {
  const { folder, entry } = resolve(folders, path);
  if (!folder) return null;
  const reading = !!(entry && reads);
  const here = reading ? folder.id + "/" + entry.id : folder.id;
  const up = reading ? folder : findFolder(folders, folder.parent); // null: the top list
  const to = up ? up.id : "";
  return {
    label: up ? "back to " + up.name : "back to monologue",
    href: href(to),
    go: () => (openedFrom.get(here) === to ? history.back() : location.replace(href(to))),
  };
}

// the text with its web addresses as links, the way a moment's description has them (feed.js linked()): trailing
// punctuation stays with the sentence, and a closing bracket only joins the address if the address opened it
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const count = (s, c) => s.split(c).length - 1;

function withLinks(text) {
  const out = [];
  let at = 0;
  for (const found of text.matchAll(URL_RE)) {
    let url = found[0];
    for (;;) {
      const end = url.slice(-1);
      if (/[.,;:!?'"]/.test(end)) url = url.slice(0, -1);
      else if (end === ")" && count(url, "(") < count(url, ")")) url = url.slice(0, -1);
      else if (end === "]" && count(url, "[") < count(url, "]")) url = url.slice(0, -1);
      else break;
    }
    if (found.index > at) out.push(text.slice(at, found.index));
    out.push(
      <a key={found.index} href={(/^www\./i.test(url) ? "https://" : "") + url} target="_blank" rel="noopener noreferrer">
        {url}
      </a>
    );
    at = found.index + url.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

// a folder: its back with the tab, and the front a shade lighter, in the text colour (feed-app.css .fa-mono-icon)
function FolderIcon() {
  return (
    <svg className="fa-mono-icon" viewBox="0 0 64 52" aria-hidden="true">
      <path className="fa-mono-icon-back" d="M4 9a4 4 0 0 1 4-4h15.5a4 4 0 0 1 2.9 1.2l3.7 3.8H56a4 4 0 0 1 4 4v29a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z" />
      <path className="fa-mono-icon-front" d="M4 19a4 4 0 0 1 4-4h48a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z" />
    </svg>
  );
}

// a text file: a page with its corner folded over, and lines of text on it
function FileIcon() {
  return (
    <svg className="fa-mono-icon fa-mono-icon-file" viewBox="0 0 48 60" aria-hidden="true">
      <path className="fa-mono-icon-page" d="M8 3h22l14 14v36a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Z" />
      <path className="fa-mono-icon-fold" d="M30 3v10a4 4 0 0 0 4 4h10Z" />
      <path className="fa-mono-icon-lines" d="M12 26h24M12 33h24M12 40h24M12 47h15" />
    </svg>
  );
}

// entries' text, once fetched, for the rest of the visit (keyed with when it last changed, so an edit shows)
const texts = new Map();
const textKey = (entry) => entry.id + ":" + (entry.updated_at || "");

// one entry, as a page to read: the title, the description, the text
function Reading({ entry, loadEntry, headingRef }) {
  const inline = typeof entry.body === "string" ? entry.body : texts.get(textKey(entry)); // demo entries carry theirs
  const [body, setBody] = useState(inline);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (body != null || !loadEntry) return;
    let live = true;
    loadEntry(entry.id).then(
      (r) => {
        const text = (r && r.body) || "";
        texts.set(textKey(entry), text);
        if (live) setBody(text);
      },
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, [entry.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const paragraphs = body ? body.split(/\n[ \t]*\n+/) : [];

  return (
    <article className="fa-mono-read">
      <h1 className="fa-mono-title" tabIndex={-1} ref={headingRef}>
        {entry.title}
      </h1>
      {entry.description && <p className="fa-mono-desc">{entry.description}</p>}
      <div className="fa-mono-body" aria-busy={body == null && !failed}>
        {failed ? (
          <p className="fa-mono-note">couldn't load this one. try again in a moment.</p>
        ) : body == null ? (
          <p className="fa-mono-note">loading…</p>
        ) : (
          paragraphs.map((p, i) => <p key={i}>{withLinks(p)}</p>)
        )}
      </div>
    </article>
  );
}

export default function Monologue({ folders, path, loadEntry, onEntry, folderTools }) {
  const { folder, entry } = resolve(folders, path);
  const view = entry && !onEntry ? "entry" : folder ? "folder" : "folders";
  const here = view === "entry" ? folder.id + "/" + entry.id : view === "folder" ? folder.id : "";

  // each view keeps its scroll position, so going back from an entry lands where you were in its folder
  const scroller = useRef(null);
  const scrolls = useRef(new Map());
  const shown = useRef(here);
  useLayoutEffect(() => {
    shown.current = here;
    if (scroller.current) scroller.current.scrollTop = scrolls.current.get(here) || 0;
  }, [here]);

  // moving to another view puts the focus on its heading, so a screen reader starts there (not on first load)
  const heading = useRef(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current && heading.current) heading.current.focus({ preventScroll: true });
    moved.current = true;
  }, [here]);

  // a tap that opens a view remembers where from (openedFrom, for wayUp)
  const open = (to) => openedFrom.set(to, here);

  if (!folders.length) return <Placeholder title="monologue" />;

  // folders as icons with their names under them: the top ones, or a folder's subfolders
  const folderList = (list, inside) => (
    <ul className={"fa-mono-list fa-mono-folders" + (inside ? " fa-mono-subfolders" : "")}>
      {list.map((f) => (
        <li key={f.id}>
          <a className="fa-mono-folder" href={href(f.id)} onClick={() => open(f.id)}>
            <FolderIcon />
            <span className="fa-mono-name">{f.name}</span>
          </a>
        </li>
      ))}
    </ul>
  );

  let page;
  if (view === "entry") {
    page = <Reading entry={entry} loadEntry={loadEntry} headingRef={heading} />;
  } else if (view === "folder") {
    page = (
      <>
        <header className="fa-mono-head">
          <h1 className="fa-mono-heading" tabIndex={-1} ref={heading}>
            {folder.name}
          </h1>
          {folderTools && <div className="fa-mono-tools">{folderTools(folder)}</div>}
        </header>
        {folder.folders.length > 0 && folderList(folder.folders, true)}
        {folder.entries.length > 0 && (
          <ul className="fa-mono-list fa-mono-entries">
            {folder.entries.map((e) => {
              const inner = (
                <>
                  <FileIcon />
                  <span className="fa-mono-entry-title">{e.title}</span>
                  {e.description && <span className="fa-mono-entry-desc">{e.description}</span>}
                </>
              );
              return (
                <li key={e.id}>
                  {onEntry ? (
                    <button type="button" className="fa-mono-entry" onClick={() => onEntry(e, folder)}>
                      {inner}
                    </button>
                  ) : (
                    <a className="fa-mono-entry" href={href(folder.id + "/" + e.id)} onClick={() => open(folder.id + "/" + e.id)}>
                      {inner}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!folder.folders.length && !folder.entries.length && (
          <p className="fa-mono-note">nothing in here yet.</p>
        )}
      </>
    );
  } else {
    page = (
      <>
        <header className="fa-mono-head">
          <h1 className="fa-mono-heading" tabIndex={-1} ref={heading}>
            monologue
          </h1>
        </header>
        {folderList(folders, false)}
      </>
    );
  }

  return (
    <div className="fa-mono" ref={scroller} onScroll={(e) => scrolls.current.set(shown.current, e.currentTarget.scrollTop)}>
      {/* its own key, so each view fades in fresh */}
      <div className="fa-mono-page" key={here} data-view={view}>
        {page}
      </div>
    </div>
  );
}
