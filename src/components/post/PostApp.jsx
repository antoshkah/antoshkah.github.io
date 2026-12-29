// the admin page (/post). signed out, it's just a coin, floating: tap it, put in the admin token (and the api's
// address), and it opens. signed in, it's the feed as people see it, but editable: the same bottom bar (React Bits
// GooeyNav, the same icons) with the feed's sections, and the coin at its end: tapping it asks, full page, whether to
// remove the token; yes, and the coin drops back in from the top, signed out. for now the sections are stereo and
// monologue: moments and archive are a work in progress, out of the bar like on the feed (their code stays).
// moments: the same year carousel; tapping a moment opens it as its page, with everything editable in place. a round
// button in the corner starts a new one. archive: the same sphere; the photo in front can be deleted, and the corner
// button adds photos. stereo: the same grid of album covers (StereoAdmin.jsx); the corner button adds an album, and
// tapping a cover opens it to edit: its links, a score for every song and the album, and the date.
// monologue: the same folders (MonologueAdmin.jsx); the corner button adds a folder, or inside one an entry, and
// tapping an entry opens it to edit. inside a folder, as on the feed, the monologue section fills the bar and the coin
// turns into the way back to the folders.
import { useCallback, useEffect, useRef, useState } from "react";
import GooeyNav from "../react-bits/GooeyNav.jsx";
import Moments from "../feed/Moments.jsx";
import Placeholder from "../feed/Placeholder.jsx";
import { foldersFrom, wayUp } from "../feed/Monologue.jsx";
import { ArchiveIcon, BackIcon, MomentsIcon, MonologueIcon, StereoIcon } from "../feed/icons.jsx";
import { useMedia, useSiteTheme } from "../feed/hooks.js";
import { albumsFrom, daysFrom, setFrom } from "../feed/stereo-albums.js";
import { url } from "../../lib/url";
import { forgetToken, getFeed, loadConnection, request, saveConnection } from "./admin-api.js";
import TokenGate from "./TokenGate.jsx";
import MomentEditor from "./MomentEditor.jsx";
import ArchiveAdmin, { ArchiveAdd } from "./ArchiveAdmin.jsx";
import StereoAdmin from "./StereoAdmin.jsx";
import MonologueAdmin from "./MonologueAdmin.jsx";
import CornerButton from "./CornerButton.jsx";
import { AddPhotosIcon, NewMomentIcon } from "./icons.jsx";
import "../feed/feed-app.css";
import "./post-app.css";

// the sections in the bar, the first one where the page opens. moments and archive are out of it for now, a work in
// progress (as on the feed, FeedApp.jsx): to bring them back, put "moments", "archive" back at the front
const SECTIONS = ["stereo", "monologue"];
const ICONS = { moments: <MomentsIcon />, archive: <ArchiveIcon />, stereo: <StereoIcon />, monologue: <MonologueIcon /> };
const NAV_ITEMS = SECTIONS.map((s) => ({ icon: ICONS[s], ariaLabel: s, href: "#" + s }));
const COIN = url("images/Coin_MK8_artwork.webp");

// the address's section (and what follows it: a monologue folder, #monologue/<folder>), or else the first one
function currentRoute() {
  const m = /^#([a-z]+)(?:\/(.+))?$/.exec(location.hash);
  if (m && SECTIONS.includes(m[1])) return { section: m[1], id: m[2] ? decodeURIComponent(m[2]) : null };
  history.replaceState(null, "", "#" + SECTIONS[0]);
  return { section: SECTIONS[0], id: null };
}

// full page: remove the token? the coin over the question, then keep or remove
function SignOutConfirm({ onKeep, onRemove }) {
  const dlg = useRef(null);
  useEffect(() => {
    dlg.current.showModal();
  }, []);
  return (
    <dialog
      ref={dlg}
      className="pa-signout"
      aria-label="remove the token"
      onCancel={(e) => {
        e.preventDefault();
        onKeep();
      }}
    >
      <img className="pa-signout-coin" src={COIN} alt="" draggable={false} />
      <p>remove the token?</p>
      <div className="pa-signout-actions">
        <button type="button" className="pa-btn" onClick={onKeep} autoFocus>
          keep
        </button>
        <button type="button" className="pa-btn pa-btn-main" onClick={onRemove}>
          remove
        </button>
      </div>
    </dialog>
  );
}

export default function PostApp() {
  const theme = useSiteTheme();
  const narrow = useMedia("(max-width: 520px)");
  const [conn, setConn] = useState(loadConnection);
  const [gate, setGate] = useState(() => (conn.api && conn.token ? "checking" : "locked")); // "checking" | "locked" | "open"
  const [data, setData] = useState(null); // { moments, byId, archive, albums, folders }
  const [route, setRoute] = useState(currentRoute);
  const section = route.section;
  const [editing, setEditing] = useState(null); // a moment, or "new"
  const [adding, setAdding] = useState(false); // the "add to archive" sheet
  const [asking, setAsking] = useState(false); // the "remove the token?" page
  const [arriving, setArriving] = useState(false); // signed out just now: the coin drops back in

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
    setAsking(false);
    setArriving(true);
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
    setData({
      moments: prepared.moments,
      byId: prepared.byId,
      archive,
      albums: albumsFrom(raw.stereo),
      days: daysFrom(raw.stereo),
      set: setFrom(raw.stereo),
      folders: foldersFrom(raw.monologue),
    });
  }, [conn]);

  useEffect(() => {
    if (gate === "open") load();
  }, [gate, load]);

  // ---------- sections ----------
  useEffect(() => {
    const sync = () => setRoute(currentRoute());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add("fa-no-scroll");
  }, []);

  if (gate !== "open") {
    return (
      <TokenGate
        api={conn.api}
        checking={gate === "checking"}
        arriving={arriving}
        onUnlock={unlock}
        onOpen={() => {
          setArriving(false);
          setGate("open");
        }}
      />
    );
  }

  const common = { conn, reload: load };

  // inside a monologue folder: the way back up, in place of the coin ({ label, href, go }), else null
  const up = data && section === "monologue" && route.id ? wayUp(data.folders, route.id, false) : null;

  let body = <p className="fa-loading">loading…</p>;
  if (data) {
    if (section === "moments") {
      body = (
        <>
          <Moments moments={data.moments} onOpen={(id) => setEditing(data.byId[id])} />
          <CornerButton label="new moment" theme={theme} onClick={() => setEditing("new")}>
            <NewMomentIcon />
          </CornerButton>
        </>
      );
    } else if (section === "archive") {
      body = (
        <>
          {data.archive.length ? (
            <ArchiveAdmin {...common} photos={data.archive} theme={theme} narrow={narrow} />
          ) : (
            <Placeholder title="archive" />
          )}
          <CornerButton label="add photos" theme={theme} onClick={() => setAdding(true)}>
            <AddPhotosIcon />
          </CornerButton>
        </>
      );
    } else if (section === "stereo") {
      body = <StereoAdmin {...common} albums={data.albums} days={data.days} set={data.set} theme={theme} />;
    } else {
      body = <MonologueAdmin {...common} folders={data.folders} path={route.id} theme={theme} />;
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
          solo={!!up}
          activeIndex={SECTIONS.indexOf(section)}
          theme={theme}
          color={theme === "dark" ? "#e8e3db" : "#1f1f1f"}
          size={narrow ? "sm" : "md"}
          particleCount={14}
          animationTime={650}
        />

        {/* the token: tap to be asked whether to remove it. inside a folder, the way back to the folders instead */}
        <button
          type="button"
          className="fa-exit pa-round pa-token"
          data-theme={theme}
          aria-label={up ? up.label : "remove the token"}
          title={up ? up.label : "token"}
          onClick={() => (up ? up.go() : setAsking(true))}
        >
          <span className="fa-exit-icon" key={up ? "back" : "coin"}>
            {up ? <BackIcon /> : <img src={COIN} alt="" draggable={false} />}
          </span>
        </button>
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

      {asking && <SignOutConfirm onKeep={() => setAsking(false)} onRemove={signOut} />}
    </div>
  );
}
