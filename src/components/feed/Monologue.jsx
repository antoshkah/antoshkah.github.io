// monologue: writing, kept in folders, everything centred. the section opens on the folders' names; tapping one lists
// its entries, newest first, each with its one sentence description; tapping an entry opens it as a page to read. a
// folder and an entry end with the moment page's back button (the circle that unwinds), one level up. the writing
// (entries' titles, descriptions and text) is in the site's serif (--font-serif), everything else in its usual font.
// every view has its own address (#monologue, #monologue/<folder>, #monologue/<folder>/<entry>), so links and the
// browser's back button work. an entry's text isn't in /feed: it's fetched when the entry is opened (loadEntry) and
// kept for the visit.
// /post shows the same lists with its edit controls passed in (onEntry, folderTools): there an entry opens in its
// editor instead of the reading page.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Placeholder from "./Placeholder.jsx";

// /feed's monologue, checked: [{ id, name, entries: [{ id, title, description, created_at, body? }] }]
export function foldersFrom(raw) {
  const folders = raw && Array.isArray(raw.folders) ? raw.folders : [];
  return folders
    .filter((f) => f && f.id && f.name)
    .map((f) => ({
      id: String(f.id),
      name: String(f.name),
      entries: (Array.isArray(f.entries) ? f.entries : []).filter((e) => e && e.id && e.title),
    }));
}

// what an address after #monologue/ points at ("<folder>" or "<folder>/<entry>"); either can be null
export function resolve(folders, path) {
  const [folderId, entryId] = (path || "").split("/");
  const folder = folders.find((f) => f.id === folderId) || null;
  const entry = (folder && entryId && folder.entries.find((e) => e.id === entryId)) || null;
  return { folder, entry };
}

// "#monologue", "#monologue/<folder>" or "#monologue/<folder>/<entry>", from a path like resolve() takes
const href = (path) => "#monologue" + (path ? "/" + path.split("/").map(encodeURIComponent).join("/") : "");

// the site's back button, as at the bottom of a moment's page (feed.js; components/BackButton.astro): a straight arrow
// in a thin circle. tapped, the circle unwinds while the rest of the view fades out (script.js backArrowGo), then
// onBack runs, unless the address changed meanwhile (the nav was tapped)
function BackButton({ label, onBack }) {
  const go = (e) => {
    const button = e.currentTarget;
    if (button.dataset.going) return;
    button.dataset.going = "";
    const at = location.hash;
    const done = () => location.hash === at && onBack();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    let wait = 720;
    if (window.backArrowGo) wait = window.backArrowGo(button, button.closest(".fa-mono-page"));
    else button.classList.add("back-going");
    setTimeout(done, wait);
  };
  return (
    <button type="button" className="icon-button back-button fa-mono-back" aria-label={label} title={label} onClick={go}>
      <svg className="back-svg" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle className="back-ring" cx="24" cy="24" r="22.5" pathLength="100" />
        <g className="back-arrow">
          <path d="M31.5 24H17.5" />
          <polyline points="22.5 17.5 16 24 22.5 30.5" />
        </g>
      </svg>
    </button>
  );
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

// entries' text, once fetched, for the rest of the visit (keyed with when it last changed, so an edit shows)
const texts = new Map();
const textKey = (entry) => entry.id + ":" + (entry.updated_at || "");

// one entry, as a page to read: the title, the description, the text, then back to its folder
function Reading({ folder, entry, loadEntry, headingRef, onBack }) {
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
      <BackButton label={"back to " + folder.name} onBack={onBack} />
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

  // where each view was opened from by a tap here: going back to it steps back through the browser's history instead
  // of adding to it. a view opened straight from its address goes up by replacing that address
  const openedFrom = useRef(new Map());
  const open = (to) => openedFrom.current.set(to, here);
  const back = (to) => {
    if (openedFrom.current.get(here) === to) history.back();
    else location.replace(href(to));
  };

  if (!folders.length) return <Placeholder title="monologue" />;

  let page;
  if (view === "entry") {
    page = (
      <Reading folder={folder} entry={entry} loadEntry={loadEntry} headingRef={heading} onBack={() => back(folder.id)} />
    );
  } else if (view === "folder") {
    page = (
      <>
        <header className="fa-mono-head">
          <h1 className="fa-mono-heading" tabIndex={-1} ref={heading}>
            {folder.name}
          </h1>
          {folderTools && <div className="fa-mono-tools">{folderTools(folder)}</div>}
        </header>
        {folder.entries.length ? (
          <ul className="fa-mono-list fa-mono-entries">
            {folder.entries.map((e) => {
              const inner = (
                <>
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
        ) : (
          <p className="fa-mono-note">nothing in here yet.</p>
        )}
        <BackButton label="back to monologue" onBack={() => back("")} />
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
        <ul className="fa-mono-list fa-mono-folders">
          {folders.map((f) => (
            <li key={f.id}>
              <a className="fa-mono-folder" href={href(f.id)} onClick={() => open(f.id)}>
                {f.name}
              </a>
            </li>
          ))}
        </ul>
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
