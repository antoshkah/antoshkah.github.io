// the feed page: a React Bits GooeyNav with its sections, each an icon. for now that's stereo and monologue: moments
// and archive are a work in progress, out of the bar (their code stays here, see SECTIONS).
//
// the feed opens straight into the first section, with the nav docked at the bottom like an app's tab bar. a small
// round exit button at the end of the bar leaves the feed for the site's menu (/main).
// each section has its own address (#moments, #archive, #stereo, #monologue; an open moment is #moments/<id>, an
// album #stereo/<album>, a monologue folder #monologue/<folder> and an entry #monologue/<folder>/<entry>), so links
// and the browser's back button work.
//
// inside a moment, an album, or a monologue folder or entry, the nav stays: its own section stretches across the
// whole bar, the others folded away, and the exit button turns into a back button, one level up (the moment to the
// moments, an album to the grid, an entry to its folder, a folder to the folders).
//
// data comes from the feed api (public/feed/config.js); without one, or if it can't be reached, demo data is
// shown. moments open in feed.js's moment page, inside the feed under its nav, with one like button (React Bits
// PulseHeart) for the whole moment.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GooeyNav from "../react-bits/GooeyNav.jsx";
import Moments from "./Moments.jsx";
import Archive from "./Archive.jsx";
import Stereo, { stereoWayUp } from "./Stereo.jsx";
import Recommend from "./Recommend.jsx";
import Today from "./Today.jsx";
import Monologue, { foldersFrom, wayUp } from "./Monologue.jsx";
import { ArchiveIcon, BackIcon, MomentsIcon, MonologueIcon, StereoIcon } from "./icons.jsx";
import { mountLike, seedCounts, setLikesApi } from "./likes.js";
import { albumsFrom, daysFrom, setFrom } from "./stereo-albums.js";
import { useMedia, useSiteTheme } from "./hooks.js";
import "./feed-app.css";

// the sections in the bar, the first one where the feed opens. moments and archive are a work in progress, so they're
// out of it for now, and their addresses open the first section instead: to bring them back, put "moments",
// "archive" back at the front (and in PostApp.jsx)
const SECTIONS = ["stereo", "monologue"];
// the bar shows an icon for each section (icons.jsx); its name is the link's label, read out and shown on hover.
// inside something (a moment, a folder), the open section stretches across the whole bar (GooeyNav solo)
const ICONS = { moments: <MomentsIcon />, archive: <ArchiveIcon />, stereo: <StereoIcon />, monologue: <MonologueIcon /> };
const NAV_ITEMS = SECTIONS.map((s) => ({ icon: ICONS[s], ariaLabel: s, href: "#" + s }));
// "#moments/abc" -> { section: "moments", id: "abc" }; anything else -> no section (null)
function parseHash(hash) {
  const legacy = /^#m\/(.+)$/.exec(hash); // the old feed's moment links
  if (legacy) return { section: "moments", id: decodeURIComponent(legacy[1]) };
  const m = /^#([a-z]+)(?:\/(.+))?$/.exec(hash);
  if (!m || !SECTIONS.includes(m[1])) return { section: null, id: null };
  return { section: m[1], id: m[2] ? decodeURIComponent(m[2]) : null };
}

// where to be: the address's section, or else the first one
function currentRoute() {
  const route = parseHash(location.hash);
  if (SECTIONS.includes(route.section)) return route;
  history.replaceState(null, "", "#" + SECTIONS[0]);
  return { section: SECTIONS[0], id: null };
}

// feed.js calls this when it shows a moment: the moment's PulseHeart
const like = (moment, host) => mountLike(moment, host, 18);

const feedApi = () => ((window.FEED_CONFIG && window.FEED_CONFIG.api) || "").replace(/\/+$/, "");

// an album recommended in the box under stereo's covers, sent to the api. a refusal carries the api's own words
// (too many this hour, the box is full) for the box to show. with demo data nothing is sent: it just says thanks
async function sendRecommendation(body) {
  const res = await fetch(feedApi() + "/stereo/recommendations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (res && res.ok) return;
  const data = res ? await res.json().catch(() => ({})) : {};
  throw new Error(data.error || "couldn't send it, try again in a bit");
}

const pretendRecommendation = () => new Promise((done) => setTimeout(done, 500));

// a monologue entry with its text (/feed lists entries without it)
function loadEntry(id) {
  return fetch(feedApi() + "/monologue/entries/" + encodeURIComponent(id)).then((res) => {
    if (!res.ok) throw new Error(res.status);
    return res.json();
  });
}

// a door with an arrow leaving it
function ExitIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

export default function FeedApp({ backHref }) {
  const theme = useSiteTheme();
  const narrow = useMedia("(max-width: 520px)");
  const [route, setRoute] = useState(currentRoute);
  const [data, setData] = useState(null); // { moments, byId, archive, albums, days, set, folders, live }
  const [note, setNote] = useState("");

  // ---------- data ----------
  useEffect(() => {
    const api = feedApi();
    const use = (raw, why) => {
      const prepared = window.Feed.prepare(raw);
      const archive = Array.isArray(raw.archive) ? raw.archive.filter((p) => p && p.src) : [];
      seedCounts(prepared.moments);
      setData({
        moments: prepared.moments,
        byId: prepared.byId,
        archive,
        albums: albumsFrom(raw.stereo),
        days: daysFrom(raw.stereo),
        set: setFrom(raw.stereo),
        folders: foldersFrom(raw.monologue),
        live: !why, // the api's own data, not the demo: recommendations are really sent
      });
      if (why) setNote(why);
    };
    const demo = (why) => {
      setLikesApi(""); // likes on demo moments stay in this browser
      use(window.Feed.demoData(), why + " · showing demo data");
    };
    if (!api) return demo("no feed api set in config.js");
    // /feed/?demo shows the demo data even with an api, e.g. to see a full archive before uploading one
    if (new URLSearchParams(location.search).has("demo")) return demo("?demo in the address");
    setLikesApi(api);
    fetch(api + "/feed")
      .then((res) => {
        if (!res.ok) throw new Error(res.status);
        return res.json();
      })
      .then((raw) => use(raw))
      .catch((e) => demo("couldn't reach the feed api (" + e.message + ")"));
  }, []);

  // ---------- addresses ----------
  useEffect(() => {
    const sync = () => setRoute(currentRoute());
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  // ---------- an open moment (feed.js draws it as a full page dialog, inside the feed so the nav stays over it) ----------
  const root = useRef(null);
  const openDlg = useRef(null);
  const pushed = useRef(false); // opened from the carousel, so closing it goes back

  const openMoment = useCallback((id) => {
    pushed.current = true;
    location.hash = "moments/" + encodeURIComponent(id);
  }, []);

  const moment = data && route.section === "moments" && route.id ? data.byId[route.id] || null : null;

  useEffect(() => {
    if (!data) return;
    const wanted = moment;
    if (wanted && !openDlg.current) {
      openDlg.current = window.Feed.openMoment(wanted, data.moments, {
        host: root.current,
        like,
        onClose: () => {
          openDlg.current = null;
          const wasPushed = pushed.current;
          pushed.current = false;
          if (!/^#moments\//.test(location.hash) && !/^#m\//.test(location.hash)) return;
          if (wasPushed) history.back();
          else {
            history.replaceState(null, "", "#moments");
            setRoute({ section: "moments", id: null });
          }
        },
      });
    } else if (!wanted && openDlg.current) {
      pushed.current = false;
      openDlg.current.close();
    }
  }, [moment, data]);

  // ---------- inside something: the way back up, in place of the exit ----------
  // { label, href, go } inside a moment, an album, or a monologue folder or entry, else null
  let up = null;
  if (moment) {
    up = { label: "back to moments", href: "#moments", go: () => openDlg.current && openDlg.current.close() };
  } else if (data && route.section === "stereo" && route.id) {
    up = stereoWayUp(data.albums, route.id);
  } else if (data && route.section === "monologue" && route.id) {
    up = wayUp(data.folders, route.id);
  }

  // ---------- layout ----------
  const activeIndex = SECTIONS.indexOf(route.section);
  const navSize = narrow ? "sm" : "md";
  const pill = theme === "dark" ? "#e8e3db" : "#1f1f1f";

  // every section fills the screen, so the page itself never scrolls
  useEffect(() => {
    document.documentElement.classList.add("fa-no-scroll");
  }, []);

  const stereoPath = route.section === "stereo" ? route.id : null;
  const monologuePath = route.section === "monologue" ? route.id : null;
  const section = useMemo(() => {
    if (!data) return <p className="fa-loading">loading…</p>;
    switch (route.section) {
      case "moments":
        return <Moments moments={data.moments} onOpen={openMoment} />;
      case "archive":
        return <Archive photos={data.archive} theme={theme} narrow={narrow} />;
      case "stereo":
        return (
          <Stereo
            albums={data.albums}
            path={stereoPath}
            header={<Today days={data.days} set={data.set} />}
            footer={<Recommend send={data.live ? sendRecommendation : pretendRecommendation} />}
          />
        );
      case "monologue":
        return <Monologue folders={data.folders} path={monologuePath} loadEntry={loadEntry} />;
      default:
        return null;
    }
  }, [data, route.section, stereoPath, monologuePath, theme, narrow, openMoment]);

  const exitLabel = up ? up.label : "leave the feed";

  return (
    <div className="fa" data-docked="" data-section={route.section} ref={root}>
      {/* under an open moment, the section is out of reach (keyboard, screen readers) */}
      <div className="fa-section" key={route.section} inert={!!moment}>
        {note && <p className="fd-note fa-note">{note}</p>}
        {section}
      </div>

      <div className="fa-nav">
        <GooeyNav
          items={NAV_ITEMS}
          solo={!!up}
          activeIndex={activeIndex}
          theme={theme}
          color={pill}
          size={navSize}
          particleCount={14}
          animationTime={650}
        />
        {/* the way out: a small round button at the bar's end, back to the site's menu. inside something it's the
            way back up instead: a link to the level above, which steps back through the history when that's where
            it came from */}
        <a
          className="fa-exit"
          data-theme={theme}
          href={up ? up.href : backHref}
          aria-label={exitLabel}
          title={exitLabel}
          onClick={(e) => {
            if (!up) return;
            e.preventDefault();
            up.go();
          }}
        >
          <span className="fa-exit-icon" key={up ? "back" : "exit"}>
            {up ? <BackIcon /> : <ExitIcon />}
          </span>
        </a>
      </div>
    </div>
  );
}
