// stereo: albums reviewed. the section opens on a grid of just their covers, the last reviewed first; tapping one
// opens its page: the cover, its name, artist and year, its score out of 10, a button for each service it's on
// (Spotify's and Apple Music's own marks, opening the album there: the app, on a phone that has it), and every song
// with its own score. every score is in colours that say how high it is: red under 4, orange under 6, yellow under
// 8, green from 8, with white text (scoreBand).
// an album's page takes the colour Spotify's player has behind it, and its text turns black or white to read on it.
// an album has its own address (#stereo/<album>), and the browser's back button works. inside one, the way back to
// the grid is the feed's exit button, which turns into a back button there (stereoWayUp, used by FeedApp).
// over the covers goes header: on the feed, the song of the day and the set (Today.jsx); on /post, their fields
// (post/TodayAdmin.jsx). under them goes footer: on the feed, the box to recommend an album (Recommend.jsx); on
// /post, the list of what was recommended (post/Recommendations.jsx). with either, the section shows even before
// there are albums.
// /post shows the same grid with onAlbum passed in: there a cover opens the album in its editor (AlbumEditor.jsx).
import { useEffect, useLayoutEffect, useRef } from "react";
import Placeholder from "./Placeholder.jsx";
import { AppleMusicLogo, SpotifyLogo } from "./icons.jsx";
import { colorsFor, duration, scoreBand, showScore } from "./stereo-albums.js";

// whether the open album was opened by a tap on the grid: going back then steps back through the browser's history
// instead of adding to it. kept outside the component, because the way back is the feed's exit button
let openedFromGrid = false;

// the way back from an album to the grid, for the exit button: { label, href, go }, or null on the grid
export function stereoWayUp(albums, id) {
  if (!id || !albums.some((a) => a.id === id)) return null;
  return {
    label: "back to stereo",
    href: "#stereo",
    go: () => (openedFromGrid ? history.back() : location.replace("#stereo")),
  };
}

// a score said out loud: "8.5 out of 10", or "not scored yet"
const scoreLabel = (score) => (score == null ? "not scored yet" : score + " out of 10");

// the album on each service it's on: a button with the service's mark (a service without a link is left out). they
// open in a new tab, or in the app on a phone that has it
const SERVICES = [
  { key: "spotify", name: "Spotify", Logo: SpotifyLogo, site: "https://open.spotify.com/" },
  { key: "apple", name: "Apple Music", Logo: AppleMusicLogo, site: "https://music.apple.com/" },
];

function Listen({ album }) {
  const on = SERVICES.filter((s) => (album[s.key] || "").startsWith(s.site));
  if (!on.length) return null;
  return (
    <p className="fa-album-listen">
      {on.map(({ key, name, Logo }) => (
        <a
          key={key}
          className="fa-listen"
          href={album[key]}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={"listen on " + name}
          title={name}
        >
          <Logo />
        </a>
      ))}
    </p>
  );
}

// an album's cover, or without one a square in its colour with its name on it
export function Cover({ album, className }) {
  if (album.cover) {
    return <img className={className} src={album.cover} alt="" loading="lazy" decoding="async" draggable={false} />;
  }
  const colors = colorsFor(album.bg);
  return (
    <span
      className={className + " fa-cover-blank"}
      style={colors ? { background: colors.bg, color: colors.ink } : undefined}
      aria-hidden="true"
    >
      <b>{album.title}</b>
      {album.artist && <span>{album.artist}</span>}
    </span>
  );
}

// the grid: every album's cover, nothing on it (its score is on its page)
function Covers({ albums, onAlbum }) {
  return (
    <ul className="fa-covers">
      {albums.map((a) => {
        const label = a.title + (a.artist ? " by " + a.artist : "");
        const inner = <Cover album={a} className="fa-cover-art" />;
        return (
          <li key={a.id}>
            {onAlbum ? (
              <button type="button" className="fa-cover" aria-label={label} title={label} onClick={() => onAlbum(a)}>
                {inner}
              </button>
            ) : (
              <a
                className="fa-cover"
                href={"#stereo/" + encodeURIComponent(a.id)}
                aria-label={label}
                title={label}
                onClick={() => (openedFromGrid = true)}
              >
                {inner}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// one album's page
function AlbumPage({ album, headingRef }) {
  const discs = new Set(album.tracks.map((t) => t.disc)).size > 1; // songs numbered by disc too: 2.1, 2.2…
  const by = [album.artist, album.year].filter(Boolean).join(" · ");

  return (
    <article className="fa-album">
      <header className="fa-album-head">
        <Cover album={album} className="fa-album-cover" />
        <h1 className="fa-album-title" tabIndex={-1} ref={headingRef}>
          {album.title}
        </h1>
        {by && <p className="fa-album-by">{by}</p>}
        <p className="fa-album-score" data-band={scoreBand(album.score)} aria-label={scoreLabel(album.score)}>
          <b>{showScore(album.score)}</b>
          <span>/10</span>
        </p>
        <Listen album={album} />
      </header>

      {album.tracks.length > 0 && (
        <ol className="fa-tracks" aria-label="songs">
          {album.tracks.map((t, i) => (
            <li key={i} className="fa-track">
              <span className="fa-track-n">{discs ? t.disc + "." + t.n : t.n || i + 1}</span>
              <span className="fa-track-name">{t.name}</span>
              <span className="fa-track-time">{duration(t.ms)}</span>
              <span className="fa-track-score" data-band={scoreBand(t.score)} aria-label={scoreLabel(t.score)}>
                {showScore(t.score)}
              </span>
            </li>
          ))}
        </ol>
      )}

    </article>
  );
}

export default function Stereo({ albums, path, onAlbum, header, footer }) {
  const album = (!onAlbum && path && albums.find((a) => a.id === path)) || null;
  const here = album ? album.id : "";

  // each view keeps its scroll position, so going back from an album lands where you were in the grid
  const scroller = useRef(null);
  const scrolls = useRef(new Map());
  const shown = useRef(here);
  useLayoutEffect(() => {
    shown.current = here;
    if (scroller.current) scroller.current.scrollTop = scrolls.current.get(here) || 0;
  }, [here]);

  // opening an album puts the focus on its name, so a screen reader starts there (not on first load). back on the
  // grid, the next album opened is from a tap again or not at all
  const heading = useRef(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current && heading.current) heading.current.focus({ preventScroll: true });
    moved.current = true;
    if (!here) openedFromGrid = false;
  }, [here]);

  if (!albums.length && !header && !footer) return <Placeholder title="stereo" />;

  const colors = album && colorsFor(album.bg);
  return (
    <div
      className="fa-stereo"
      ref={scroller}
      data-view={album ? "album" : "grid"}
      style={colors ? { "--bg": colors.bg, "--text": colors.ink } : undefined}
      onScroll={(e) => scrolls.current.set(shown.current, e.currentTarget.scrollTop)}
    >
      {/* its own key, so each view fades in fresh */}
      <div className="fa-stereo-page" key={here}>
        {album ? (
          <AlbumPage album={album} headingRef={heading} />
        ) : (
          <>
            {header}
            {albums.length > 0 && <Covers albums={albums} onAlbum={onAlbum} />}
            {footer}
          </>
        )}
      </div>
    </div>
  );
}
