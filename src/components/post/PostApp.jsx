// the admin page (/post). signed out, it's just a coin, floating: tap it, put in the admin token (and the api's
// address), and it opens. signed in, it's the feed as people see it, but editable: the same bottom bar (React Bits
// GooeyNav) with moments, archive and stereo, plus two round buttons at its end:
//   +   add something: a new moment, or photos for the archive
//   ⚙   remove the token (back to the coin)
// moments: the same year carousel; tapping a moment opens it as its page, with everything editable in place.
// archive: the same sphere; the photo in front can be deleted. stereo: the same dial; the genre's name, colour and
// its song's Spotify and Apple Music links are edited above its players.
import { useCallback, useEffect, useState } from "react";
import GooeyNav from "../react-bits/GooeyNav.jsx";
import Moments from "../feed/Moments.jsx";
import { useMedia, useSiteTheme } from "../feed/hooks.js";
import { genresFrom } from "../feed/stereo-tracks.js";
import { forgetToken, getFeed, loadConnection, request, saveConnection } from "./admin-api.js";
import TokenGate from "./TokenGate.jsx";
import MomentEditor from "./MomentEditor.jsx";
import ArchiveAdmin, { ArchiveAdd } from "./ArchiveAdmin.jsx";
import StereoAdmin from "./StereoAdmin.jsx";
import "../feed/feed-app.css";
import "./post-app.css";

const SECTIONS = ["moments", "archive", "stereo"];
const NAV_ITEMS = SECTIONS.map((s) => ({ label: s, href: "#" + s }));

// the address's section, or else moments
function currentSection() {
  const fromHash = location.hash.slice(1);
  if (SECTIONS.includes(fromHash)) return fromHash;
  history.replaceState(null, "", "#moments");
  return "moments";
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

// a round button on the bar with a small menu floating above it
function PopButton({ name, label, icon, open, onToggle, theme, className = "", children }) {
  return (
    <div className="pa-pop-wrap">
      <button
        type="button"
        className={"fa-exit pa-round " + className}
        data-theme={theme}
        data-open={open ? "" : undefined}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onToggle(open ? null : name)}
      >
        {icon}
      </button>
      <div className="pa-pop" role="menu" data-theme={theme} data-open={open ? "" : undefined}>
        {children(open ? 0 : -1)}
      </div>
    </div>
  );
}

export default function PostApp() {
  const theme = useSiteTheme();
  const narrow = useMedia("(max-width: 520px)");
  const [conn, setConn] = useState(loadConnection);
  const [gate, setGate] = useState(() => (conn.api && conn.token ? "checking" : "locked")); // "checking" | "locked" | "open"
  const [data, setData] = useState(null); // { moments, byId, archive, genres }
  const [section, setSection] = useState(currentSection);
  const [editing, setEditing] = useState(null); // a moment, or "new"
  const [adding, setAdding] = useState(false); // the "add to archive" sheet
  const [menu, setMenu] = useState(null); // the open bar menu: "plus" | "gear" | null

  // ---------- signing in ----------
  // true if the api takes this token (the gate shakes otherwise)
  const unlock = useCallback(async (next) => {
    try {
      await request(next, "GET", "/me");
    } catch {
      return false;
    }
    saveConnection(next);
    setConn(next);
    return true;
  }, []);

  // a token kept from last time: check it's still good
  useEffect(() => {
    if (gate !== "checking") return;
    let live = true;
    request(conn, "GET", "/me").then(
      () => live && setGate("open"),
      () => live && setGate("locked")
    );
    return () => {
      live = false;
    };
  }, [gate, conn]);

  const signOut = () => {
    setMenu(null);
    forgetToken();
    setConn(loadConnection());
    setData(null);
    setEditing(null);
    setAdding(false);
    setGate("locked");
  };

  // ---------- data ----------
  const load = useCallback(async () => {
    let raw;
    try {
      raw = await getFeed(conn);
    } catch {
      raw = { moments: [], archive: [] };
    }
    const prepared = window.Feed.prepare(raw);
    const archive = Array.isArray(raw.archive) ? raw.archive.filter((p) => p && p.src) : [];
    setData({ moments: prepared.moments, byId: prepared.byId, archive, genres: genresFrom(raw.stereo) });
  }, [conn]);

  useEffect(() => {
    if (gate === "open") load();
  }, [gate, load]);

  // ---------- sections ----------
  useEffect(() => {
    const sync = () => setSection(currentSection());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add("fa-no-scroll");
  }, []);

  // a bar menu closes on escape or a tap elsewhere
  useEffect(() => {
    if (!menu) return;
    const onKey = (e) => e.key === "Escape" && setMenu(null);
    const onDown = (e) => !e.target.closest(".pa-pop-wrap") && setMenu(null);
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [menu]);

  if (gate !== "open") {
    return <TokenGate api={conn.api} checking={gate === "checking"} onUnlock={unlock} onOpen={() => setGate("open")} />;
  }

  const add = (what) => {
    setMenu(null);
    if (what === "moment") setEditing("new");
    else {
      if (section !== "archive") location.hash = "archive";
      setAdding(true);
    }
  };

  const common = { conn, reload: load };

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

        <PopButton name="plus" label="add" icon={<PlusIcon />} open={menu === "plus"} onToggle={setMenu} theme={theme} className="pa-plus">
          {(tab) => (
            <>
              <button type="button" role="menuitem" tabIndex={tab} onClick={() => add("moment")}>
                new moment
              </button>
              <button type="button" role="menuitem" tabIndex={tab} onClick={() => add("archive")}>
                add to archive
              </button>
            </>
          )}
        </PopButton>

        <PopButton name="gear" label="settings" icon={<GearIcon />} open={menu === "gear"} onToggle={setMenu} theme={theme} className="pa-gear">
          {(tab) => (
            <button type="button" role="menuitem" tabIndex={tab} onClick={signOut}>
              remove token
            </button>
          )}
        </PopButton>
      </div>

      {editing && data && (
        <MomentEditor
          {...common}
          moment={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}

      {adding && data && <ArchiveAdd {...common} count={data.archive.length} onClose={() => setAdding(false)} />}
    </div>
  );
}
