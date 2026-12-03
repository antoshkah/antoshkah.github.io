// the feed page: a React Bits GooeyNav with four sections — moments, archive, stereo, monologue.
//
// on arrival the nav sits in the middle of the screen with nothing picked. picking a section opens it and the
// nav glides down to the bottom, where it stays. each section has its own address (#moments, #archive, #stereo,
// #monologue; an open moment is #moments/<id>), so links and the back button work.
//
// data comes from the feed api (public/feed/config.js); without one, or if it can't be reached, demo data is
// shown. moments open in feed.js's moment page, with a like button (React Bits PulseHeart) on every photo.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GooeyNav from "../react-bits/GooeyNav.jsx";
import Moments from "./Moments.jsx";
import Archive from "./Archive.jsx";
import Stereo from "./Stereo.jsx";
import Monologue from "./Monologue.jsx";
import { mountLike, seedCounts, setLikesApi } from "./likes.js";
import "./feed-app.css";

const SECTIONS = ["moments", "archive", "stereo", "monologue"];
const NAV_ITEMS = SECTIONS.map((s) => ({ label: s, href: "#" + s }));

// "#moments/abc" -> { section: "moments", id: "abc" }; anything else -> the landing (section null)
function parseHash(hash) {
  const legacy = /^#m\/(.+)$/.exec(hash); // the old feed's moment links
  if (legacy) return { section: "moments", id: decodeURIComponent(legacy[1]) };
  const m = /^#([a-z]+)(?:\/(.+))?$/.exec(hash);
  if (!m || !SECTIONS.includes(m[1])) return { section: null, id: null };
  return { section: m[1], id: m[2] ? decodeURIComponent(m[2]) : null };
}

function useSiteTheme() {
  const read = () => (document.body.classList.contains("theme-dark") ? "dark" : "light");
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const on = () => setTheme(read());
    window.addEventListener("site-theme-change", on);
    return () => window.removeEventListener("site-theme-change", on);
  }, []);
  return theme;
}

function useNarrow(query = "(max-width: 520px)") {
  const [narrow, setNarrow] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return narrow;
}

// feed.js calls this for every photo it shows: a PulseHeart, bigger in the full screen viewer
const like = (item, host) => mountLike(item, host, host.classList.contains("lb-like") ? 24 : 18);

function BackArrow() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path className="back-tail" d="M20 19C20 14 16 10 11 10H5"></path>
      <polyline points="9 14 5 10 9 6"></polyline>
    </svg>
  );
}

// waits for the page to say the feed is open (pages/feed: after the countdown), so nothing loads or draws while
// the countdown is up
export default function FeedPage(props) {
  const [open, setOpen] = useState(() => !!window.__feedOpen);
  useEffect(() => {
    if (open) return;
    const on = () => setOpen(true);
    window.addEventListener("feed-open", on);
    return () => window.removeEventListener("feed-open", on);
  }, [open]);
  return open ? <FeedApp {...props} /> : null;
}

function FeedApp({ backHref }) {
  const theme = useSiteTheme();
  const narrow = useNarrow();
  const [route, setRoute] = useState(() => parseHash(location.hash));
  const [data, setData] = useState(null); // { moments, archive }
  const [note, setNote] = useState("");

  // ---------- data ----------
  useEffect(() => {
    const api = ((window.FEED_CONFIG && window.FEED_CONFIG.api) || "").replace(/\/+$/, "");
    const use = (raw, why) => {
      const prepared = window.Feed.prepare(raw);
      const archive = Array.isArray(raw.archive) ? raw.archive.filter((p) => p && p.src) : [];
      seedCounts(prepared.moments.flatMap((m) => m.media).concat(archive));
      setData({ moments: prepared.moments, byId: prepared.byId, archive });
      if (why) setNote(why);
    };
    const demo = (why) => use(window.Feed.demoData(), why + " · showing demo moments");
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
    const sync = () => setRoute(parseHash(location.hash));
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  const goHome = useCallback((button) => {
    const leave = () => {
      history.pushState(null, "", location.pathname + location.search);
      setRoute({ section: null, id: null });
      if (button && window.backArrowReset) window.backArrowReset(button);
    };
    if (button && window.backArrowGo && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.backArrowGo(button);
      setTimeout(leave, 320);
    } else leave();
  }, []);

  // ---------- an open moment (feed.js draws it as a full page dialog) ----------
  const openDlg = useRef(null);
  const pushed = useRef(false); // opened from the carousel, so closing it goes back

  const openMoment = useCallback((id) => {
    pushed.current = true;
    location.hash = "moments/" + encodeURIComponent(id);
  }, []);

  useEffect(() => {
    if (!data) return;
    const wanted = route.section === "moments" && route.id ? data.byId[route.id] : null;
    if (wanted && !openDlg.current) {
      openDlg.current = window.Feed.openMoment(wanted, data.moments, {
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
  }, [route, data]);

  // ---------- layout ----------
  const docked = route.section !== null;
  const activeIndex = docked ? SECTIONS.indexOf(route.section) : -1;
  const navSize = docked ? (narrow ? "sm" : "md") : narrow ? "md" : "lg";
  const pill = theme === "dark" ? "#e8e3db" : "#1f1f1f";

  // the page itself doesn't scroll under the sphere, the stereo or the scanner, only under the moments
  useEffect(() => {
    const fixed = route.section && route.section !== "moments";
    document.documentElement.classList.toggle("fa-no-scroll", !!fixed);
    if (route.section) window.scrollTo(0, 0);
  }, [route.section]);

  const section = useMemo(() => {
    if (!data) return <p className="fa-loading">loading…</p>;
    switch (route.section) {
      case "moments":
        return <Moments moments={data.moments} onOpen={openMoment} />;
      case "archive":
        return <Archive photos={data.archive} theme={theme} like={like} narrow={narrow} />;
      case "stereo":
        return <Stereo active />;
      case "monologue":
        return <Monologue theme={theme} />;
      default:
        return null;
    }
  }, [data, route.section, theme, narrow, openMoment]);

  return (
    <div className="fa" data-docked={docked ? "" : undefined} data-section={route.section || "home"}>
      {/* the landing: the title over the nav, the site's back arrow under it */}
      <div className="fa-landing" aria-hidden={docked}>
        <h1 className="fd-title fa-title" aria-label="feed">
          {"feed".split("").map((ch, i) => (
            <span key={i} className="wip-cut" aria-hidden="true">
              {ch}
            </span>
          ))}
        </h1>
        <div className="fa-landing-back">
          <a className="icon-button back-button" href={backHref} aria-label="back" tabIndex={docked ? -1 : 0}>
            <BackArrow />
          </a>
        </div>
      </div>

      {docked && (
        <>
          <header className="fa-top">
            <button type="button" className="icon-button back-button fa-home" aria-label="back to the menu" title="back to the menu" onClick={(e) => goHome(e.currentTarget)}>
              <BackArrow />
            </button>
            <span className="fa-top-label">{route.section}</span>
          </header>
          <div className="fa-section" key={route.section}>
            {note && <p className="fd-note fa-note">{note}</p>}
            {section}
          </div>
        </>
      )}

      <div className="fa-nav">
        <GooeyNav
          items={NAV_ITEMS}
          activeIndex={activeIndex}
          theme={theme}
          color={pill}
          size={navSize}
          particleCount={14}
          animationTime={650}
        />
      </div>
    </div>
  );
}
