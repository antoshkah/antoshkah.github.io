// the admin page (/post): the feed as people see it, but editable. the same bottom bar (React Bits GooeyNav) with
// moments, archive and stereo, plus two round buttons at its end:
//   +   add something: a new moment, or photos for the archive
//   ⚙   settings: the api address and admin token (the dot on it is green once connected)
// moments: the same year carousel; tapping a moment opens it as its page, with everything editable in place.
// archive: the same sphere; the photo in front can be deleted. stereo: the same wheel; the genre's name, colour and
// its song's Spotify and Apple Music links are edited beside its players.
// without a connection it shows the demo data and nothing can be saved.
import { useCallback, useEffect, useState } from "react";
import GooeyNav from "../react-bits/GooeyNav.jsx";
import Moments from "../feed/Moments.jsx";
import { useMedia, useSiteTheme } from "../feed/hooks.js";
import { genresFrom } from "../feed/stereo-tracks.js";
import { getFeed, loadConnection, request } from "./admin-api.js";
import MomentEditor from "./MomentEditor.jsx";
import ArchiveAdmin, { ArchiveAdd } from "./ArchiveAdmin.jsx";
import StereoAdmin from "./StereoAdmin.jsx";
import Settings from "./Settings.jsx";
import "../feed/feed-app.css";
import "./post-app.css";

const SECTIONS = ["moments", "archive", "stereo"];
const NAV_ITEMS = SECTIONS.map((s) => ({ label: s, href: "#" + s }));
const LAST_SECTION = "post-section"; // localStorage: the section open last time

function currentSection() {
  const fromHash = location.hash.slice(1);
  if (SECTIONS.includes(fromHash)) return fromHash;
  let saved = null;
  try {
    saved = localStorage.getItem(LAST_SECTION);
  } catch {}
  const section = SECTIONS.includes(saved) ? saved : "moments";
  history.replaceState(null, "", "#" + section);
  return section;
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export default function PostApp() {
  const theme = useSiteTheme();
  const narrow = useMedia("(max-width: 520px)");
  const [conn, setConn] = useState(loadConnection);
  const [link, setLink] = useState({ connected: false, note: "connecting…" });
  const [data, setData] = useState(null); // { moments, byId, archive, genres }
  const [section, setSection] = useState(currentSection);
  const [editing, setEditing] = useState(null); // a moment, or "new"
  const [adding, setAdding] = useState(false); // the "add to archive" sheet
  const [plusOpen, setPlusOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // ---------- connection + data ----------
  const load = useCallback(async (connected) => {
    let raw;
    if (connected) {
      try {
        raw = await getFeed(conn);
      } catch (e) {
        setLink({ connected, note: "connected, but couldn't load the feed (" + e.message + ")" });
      }
    }
    if (!raw) raw = window.Feed.demoData();
    const prepared = window.Feed.prepare(raw);
    const archive = Array.isArray(raw.archive) ? raw.archive.filter((p) => p && p.src) : [];
    setData({ moments: prepared.moments, byId: prepared.byId, archive, genres: genresFrom(raw.stereo) });
  }, [conn]);

  useEffect(() => {
    let live = true;
    (async () => {
      let connected = false;
      let note;
      if (!conn.api || !conn.token) note = "not connected · showing demo data, nothing can be saved";
      else {
        try {
          await request(conn, "GET", "/me");
          connected = true;
          note = "connected";
        } catch (e) {
          note = "not connected (" + e.message + ") · showing demo data";
        }
      }
      if (!live) return;
      setLink({ connected, note });
      await load(connected);
    })();
    return () => {
      live = false;
    };
  }, [conn, load]);

  const reload = useCallback(() => load(link.connected), [load, link.connected]);

  // ---------- sections ----------
  useEffect(() => {
    const sync = () => setSection(currentSection());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LAST_SECTION, section);
    } catch {}
  }, [section]);

  useEffect(() => {
    document.documentElement.classList.add("fa-no-scroll");
  }, []);

  // the + menu closes on escape or a tap elsewhere
  useEffect(() => {
    if (!plusOpen) return;
    const onKey = (e) => e.key === "Escape" && setPlusOpen(false);
    const onDown = (e) => !e.target.closest(".pa-plus-wrap") && setPlusOpen(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [plusOpen]);

  const add = (what) => {
    setPlusOpen(false);
    if (what === "moment") setEditing("new");
    else {
      if (section !== "archive") location.hash = "archive";
      setAdding(true);
    }
  };

  const common = { conn, connected: link.connected, reload };

  let body = <p className="fa-loading">loading…</p>;
  if (data) {
    if (section === "moments") {
      body = <Moments moments={data.moments} onOpen={(id) => setEditing(data.byId[id])} />;
    } else if (section === "archive") {
      body = <ArchiveAdmin {...common} photos={data.archive} theme={theme} narrow={narrow} onAdd={() => setAdding(true)} />;
    } else {
      body = <StereoAdmin {...common} genres={data.genres} />;
    }
  }

  return (
    <div className="fa pa-app" data-docked="" data-section={section}>
      <div className="fa-section" key={section}>
        {!link.connected && <p className="fd-note fa-note">{link.note}</p>}
        {body}
      </div>

      <div className="fa-nav">
        <GooeyNav
          items={NAV_ITEMS}
          activeIndex={SECTIONS.indexOf(section)}
          theme={theme}
          color={theme === "dark" ? "#e8e3db" : "#1f1f1f"}
          size={narrow ? "sm" : "md"}
          particleCount={14}
          animationTime={650}
        />

        <div className="pa-plus-wrap">
          <button
            type="button"
            className="fa-exit pa-round"
            data-theme={theme}
            data-open={plusOpen ? "" : undefined}
            aria-label="add"
            title="add"
            aria-haspopup="menu"
            aria-expanded={plusOpen}
            onClick={() => setPlusOpen((o) => !o)}
          >
            <PlusIcon />
          </button>
          <div className="pa-plus-menu" role="menu" data-theme={theme} data-open={plusOpen ? "" : undefined}>
            <button type="button" role="menuitem" tabIndex={plusOpen ? 0 : -1} onClick={() => add("moment")}>
              new moment
            </button>
            <button type="button" role="menuitem" tabIndex={plusOpen ? 0 : -1} onClick={() => add("archive")}>
              add to archive
            </button>
          </div>
        </div>

        <button
          type="button"
          className="fa-exit pa-round pa-gear"
          data-theme={theme}
          data-connected={link.connected ? "" : undefined}
          aria-label={"settings · " + link.note}
          title={"settings · " + link.note}
          onClick={() => setSettingsOpen(true)}
        >
          <GearIcon />
        </button>
      </div>

      {editing && data && (
        <MomentEditor
          {...common}
          moment={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await reload();
          }}
        />
      )}

      {adding && data && (
        <ArchiveAdd {...common} count={data.archive.length} onClose={() => setAdding(false)} />
      )}

      {settingsOpen && (
        <Settings
          conn={conn}
          note={link.note}
          onClose={() => setSettingsOpen(false)}
          onChange={(next) => {
            setSettingsOpen(false);
            setLink({ connected: false, note: "connecting…" });
            setConn(next);
          }}
        />
      )}
    </div>
  );
}
