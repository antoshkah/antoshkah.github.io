// one reviewed album, on its own page over everything (like a monologue entry's editor), laid out like the album's
// page on the feed (feed-app.css fa-album-*, in its colour) but editable: first its two links (Apple Music's field
// also searches: type an album's name and tap it in the list), then what the api read from them (the cover, name,
// artist, year and every song), a score out of 10 for the album and for each song (in halves, or none yet), and the
// day it was reviewed.
// a new or changed link is looked up straight away, so the album shows before it's saved: Apple gives its details and
// songs, asked from this browser (apple-search.js: Apple can turn the api's Cloudflare servers away), and Spotify the
// page's colour, read by the api (GET /stereo/lookup), along with the details and songs when there's no Apple link or
// Apple can't be read. songs keep their scores across a look-up when their names match.
import { useEffect, useRef, useState } from "react";
import { request } from "./admin-api.js";
import { lookupAppleAlbum, searchAppleAlbums } from "./apple-search.js";
import { AppleMusicLogo, SpotifyLogo } from "../feed/icons.jsx";
import { Cover } from "../feed/Stereo.jsx";
import { appleAlbum, average, colorsFor, duration, SCORES, scoreBand, spotifyAlbum } from "../feed/stereo-albums.js";

const LINK_RE = /^\s*(https?:|[\w.-]*apple\.com)/i; // typed text that's a link, not a search
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, the device's own day

const EMPTY = {
  apple: "",
  spotify: "",
  title: "",
  artist: "",
  year: "",
  cover: "",
  bg: "",
  tracks: [],
  score: null,
};

// Apple Music's albums for a search, once it's two letters or more and the typing pauses: { albums, note }, the note
// being "searching…", "nothing found" or "search failed". a newer search cancels an older one still on its way
function useAppleSearch(term, country) {
  const [albums, setAlbums] = useState([]);
  const [note, setNote] = useState("");
  const on = term.length >= 2;

  useEffect(() => {
    if (!on) {
      setAlbums([]);
      setNote("");
      return;
    }
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      setNote("searching…");
      try {
        const found = await searchAppleAlbums(term, country, stop.signal);
        setAlbums(found);
        setNote(found.length ? "" : "nothing found");
      } catch (e) {
        if (e.name === "AbortError") return;
        setAlbums([]);
        setNote("search failed");
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [term, country, on]);

  return on ? { albums, note } : { albums: [], note: "" };
}

// a score out of 10: a dropdown of none ("–"), 0, 0.5 … 10, in its score's colours like on the feed. on a phone it
// opens the system's wheel
function ScorePick({ value, onChange, label, className = "" }) {
  return (
    <label className={"pa-score " + className} data-empty={value == null ? "" : undefined} data-band={scoreBand(value)}>
      <select
        value={value == null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        aria-label={label}
      >
        <option value="">–</option>
        {SCORES.map((s) => (
          <option key={s} value={String(s)}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function AlbumEditor({ conn, album, country, onClose, onSaved }) {
  const isNew = !album;
  const [f, setF] = useState(() =>
    album ? { ...album, tracks: album.tracks.map((t) => ({ ...t })) } : { ...EMPTY, date: today() }
  );
  const [appleText, setAppleText] = useState(album ? album.apple : "");
  const [spotifyText, setSpotifyText] = useState(album ? album.spotify : "");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(false);
  const [status, setStatus] = useState("");
  const viewRef = useRef(null);

  const set = (patch) => {
    setF((a) => ({ ...a, ...patch }));
    setDirty(true);
  };

  // what's typed in a link field becomes the album's link once it's one the api takes, or "" once the field is
  // emptied; anything else (a search in Apple Music's field, a link to something that isn't an album) leaves the
  // link as it was
  const appleTyped = appleText.trim();
  const term = appleTyped && !LINK_RE.test(appleTyped) ? appleTyped : "";
  const appleBad = !!appleTyped && !term && !appleAlbum(appleTyped);
  const spotifyTyped = spotifyText.trim();
  const spotifyBad = !!spotifyTyped && !spotifyAlbum(spotifyTyped);
  const { albums: found, note } = useAppleSearch(term, country);

  const typeLink = (service, text, check, setText) => {
    setText(text);
    const link = check(text.trim());
    if ((link || !text.trim()) && link !== f[service]) set({ [service]: link });
  };

  const pick = (result) => {
    setAppleText(result.link);
    if (result.link !== f.apple) set({ apple: result.link });
  };

  // a link changed: what the album is, from Apple (asked from here) and Spotify (read by the api), both at once. a
  // newer change cancels the look-up still on its way
  const looked = useRef(album ? album.apple + " " + album.spotify : " ");
  useEffect(() => {
    const key = f.apple + " " + f.spotify;
    if (key === looked.current || (!f.apple && !f.spotify)) {
      setLooking(false);
      setStatus((s) => (s === "looking it up…" ? "" : s));
      return;
    }
    let live = true;
    const stop = new AbortController();
    setLooking(true);
    setStatus("looking it up…");
    // each answer as { r } or, if it failed, { e }
    const settle = (promise) => promise.then((r) => ({ r }), (e) => ({ e }));
    const timer = setTimeout(async () => {
      const [apple, spotify] = await Promise.all([
        f.apple ? settle(lookupAppleAlbum(f.apple, stop.signal)) : {},
        f.spotify ? settle(request(conn, "GET", "/stereo/lookup?" + new URLSearchParams({ spotify: f.spotify }))) : {},
      ]);
      if (!live) return;
      setLooking(false);
      const a = apple.r;
      const sp = spotify.r || {};
      const found = a || spotify.r;
      if (!found) {
        const why = [apple.e && "Apple Music: " + apple.e.message, spotify.e && "Spotify: " + spotify.e.message];
        setStatus("couldn't look it up (" + why.filter(Boolean).join("; ") + ")");
        return;
      }
      looked.current = key;
      setF((x) => {
        const scores = new Map(x.tracks.map((t) => [t.name.toLowerCase(), t.score]));
        const tracks = found.tracks.length ? found.tracks : sp.tracks || [];
        return {
          ...x,
          title: found.title,
          artist: found.artist || sp.artist || "",
          year: found.year || sp.year || "",
          cover: found.cover || sp.cover || "",
          bg: sp.bg || "",
          tracks: tracks.map((t) => ({ ...t, score: scores.get(t.name.toLowerCase()) ?? null })),
        };
      });
      setStatus(apple.e ? "Apple Music couldn't be read (" + apple.e.message + "), so this is Spotify's" : "");
    }, 300);
    return () => {
      live = false;
      stop.abort();
      clearTimeout(timer);
    };
  }, [f.apple, f.spotify]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // the focus starts on the page (a new album's in Apple Music's field, ready to search)
  useEffect(() => {
    if (isNew) viewRef.current.querySelector("input").focus({ preventScroll: true });
    else viewRef.current.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const canSave =
    !busy && !looking && !!f.title && !!(f.apple || f.spotify) && !appleBad && !spotifyBad && (isNew || dirty);

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    setStatus("saving…");
    const body = {
      apple: f.apple,
      spotify: f.spotify,
      title: f.title,
      artist: f.artist,
      year: f.year,
      cover: f.cover,
      bg: f.bg,
      tracks: f.tracks.map(({ n, disc, name, ms, score }) => ({ n, disc, name, ms, score })),
      score: f.score,
      date: f.date || today(),
    };
    try {
      if (isNew) await request(conn, "POST", "/stereo/albums", body);
      else await request(conn, "PATCH", "/stereo/albums/" + encodeURIComponent(album.id), body);
      setDirty(false);
      await onSaved();
    } catch (e) {
      setStatus("failed: " + e.message);
      setBusy(false);
    }
  };

  const del = async () => {
    if (busy || !confirm(`delete "${album.title}"?`)) return;
    setBusy(true);
    setStatus("deleting…");
    try {
      await request(conn, "DELETE", "/stereo/albums/" + encodeURIComponent(album.id));
      await onSaved();
    } catch (e) {
      setStatus("failed: " + e.message);
      setBusy(false);
    }
  };

  const setTrack = (i, score) => set({ tracks: f.tracks.map((t, j) => (j === i ? { ...t, score } : t)) });

  const colors = colorsFor(f.bg);
  const avg = average(f.tracks);
  const discs = new Set(f.tracks.map((t) => t.disc)).size > 1;
  const by = [f.artist, f.year].filter(Boolean).join(" · ");

  return (
    <div
      ref={viewRef}
      tabIndex={-1}
      className="pe mo-view pe-album"
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? "new album" : "edit " + album.title}
      style={colors ? { "--bg": colors.bg, "--text": colors.ink } : undefined}
    >
      <article className="fa-album pe-album-page">
        <div className="pe-album-links">
          <label className="pa-field">
            <span className="pe-album-service">
              <AppleMusicLogo /> apple music
            </span>
            {/* a search needs spaces, which the phone's url keyboard doesn't have */}
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              value={appleText}
              placeholder="search an album, or paste its link"
              onChange={(e) => typeLink("apple", e.target.value, appleAlbum, setAppleText)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && term && found.length) pick(found[0]);
              }}
              data-bad={appleBad ? "" : undefined}
              disabled={busy}
            />
          </label>
          {term.length >= 2 && (
            <div className="pa-search-list">
              {note && (
                <p className="pa-search-note" role="status">
                  {note}
                </p>
              )}
              {found.map((r) => (
                <button key={r.id} type="button" className="pa-search-song" onClick={() => pick(r)} disabled={busy}>
                  <img src={r.cover} alt="" width="44" height="44" loading="lazy" />
                  <span>
                    <span className="pa-search-name">{r.name}</span>
                    <span className="pa-search-meta">{[r.artist, r.year].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          <label className="pa-field">
            <span className="pe-album-service">
              <SpotifyLogo /> spotify
            </span>
            <input
              type="url"
              inputMode="url"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              value={spotifyText}
              placeholder="paste the album's Spotify link"
              onChange={(e) => typeLink("spotify", e.target.value, spotifyAlbum, setSpotifyText)}
              data-bad={spotifyBad ? "" : undefined}
              disabled={busy}
            />
          </label>
        </div>

        {f.title ? (
          <>
            <header className="fa-album-head">
              <Cover album={f} className="fa-album-cover" />
              <h1 className="fa-album-title">{f.title}</h1>
              {by && <p className="fa-album-by">{by}</p>}
              <div className="fa-album-score">
                <ScorePick
                  value={f.score}
                  onChange={(score) => set({ score })}
                  label="the album's score, out of 10"
                  className="pa-score-big"
                />
                <span>/10</span>
              </div>
              {avg != null && <p className="pe-album-hint">the songs average {avg}</p>}
              <label className="fa-album-date pe-album-date">
                reviewed{" "}
                <input
                  type="date"
                  value={f.date}
                  onChange={(e) => set({ date: e.target.value })}
                  aria-label="the day it was reviewed"
                  disabled={busy}
                />
              </label>
            </header>

            {f.tracks.length > 0 && (
              <ol className="fa-tracks" aria-label="songs">
                {f.tracks.map((t, i) => (
                  <li key={i} className="fa-track">
                    <span className="fa-track-n">{discs ? t.disc + "." + t.n : t.n || i + 1}</span>
                    <span className="fa-track-name">{t.name}</span>
                    <span className="fa-track-time">{duration(t.ms)}</span>
                    <ScorePick
                      value={t.score}
                      onChange={(score) => setTrack(i, score)}
                      label={t.name + ", its score out of 10"}
                      className="pe-track-score"
                    />
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : (
          <p className="pe-album-note">
            {looking ? "looking it up…" : "search Apple Music for the album, or paste its Apple Music or Spotify link."}
          </p>
        )}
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
        <span className="pe-status" role="status">
          {status}
        </span>
        <button type="button" className="pa-btn pa-btn-main" onClick={save} disabled={!canSave}>
          {isNew ? "post" : "save"}
        </button>
      </div>
    </div>
  );
}
