// stereo: albums reviewed. each has its Spotify and Apple Music links, what the api read from them (name, artist,
// year, cover, every song, and the colour Spotify's player paints behind it), a score out of 10 in halves for each
// song and one for the whole album, and the day it was reviewed (not shown: it puts the newest first).
// the albums come with the feed (/feed's stereo.albums) and are set on /post (AlbumEditor.jsx). helpers for both:
// checking what came, scores, the page's colours and the two services' links. stereo's song of the day and its set
// (stereo.days, stereo.set: Today.jsx, post/TodayAdmin.jsx) come with the feed too, and their helpers are at the end.
const HEX_RE = /^#[0-9a-f]{6}$/i;

// every score there is, for /post's pickers: 0, 0.5, 1 … 10
export const SCORES = Array.from({ length: 21 }, (_, i) => i / 2);

// a score: 0 to 10 in steps of a half, or null (not scored yet)
export function scoreOf(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 10 && Number.isInteger(n * 2) ? n : null;
}

// a score's colour band (feed-app.css [data-band]): red under 4, orange under 6, yellow under 8, green from 8 up.
// undefined with no score, which stays in the page's own colours
export function scoreBand(score) {
  if (score == null) return undefined;
  return score < 4 ? "low" : score < 6 ? "mid" : score < 8 ? "good" : "great";
}

// a score as it's shown: "8.5", "7", or "–" when there's none
export const showScore = (score) => (score == null ? "–" : String(score));

// the songs' scores averaged, to one decimal (null if none is scored yet): a hint on /post for the album's own score
export function average(tracks) {
  const scored = tracks.map((t) => t.score).filter((s) => s != null);
  return scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 10) / 10 : null;
}

// /feed's albums, checked: [{ id, title, artist, year, cover, bg, spotify, apple, score, tracks, date }],
// each track { n, disc, name, ms, score }. a cover is an https address (or, in the demo, a drawn placeholder)
export function albumsFrom(stereo) {
  const list = stereo && Array.isArray(stereo.albums) ? stereo.albums : [];
  return list
    .filter((a) => a && a.id && a.title)
    .map((a) => ({
      id: String(a.id),
      title: String(a.title),
      artist: a.artist ? String(a.artist) : "",
      year: a.year ? String(a.year) : "",
      cover: typeof a.cover === "string" && /^(https:\/\/|data:image\/)/.test(a.cover) ? a.cover : "",
      bg: HEX_RE.test(a.bg || "") ? a.bg : "",
      spotify: typeof a.spotify === "string" ? a.spotify : "",
      apple: typeof a.apple === "string" ? a.apple : "",
      score: scoreOf(a.score),
      tracks: (Array.isArray(a.tracks) ? a.tracks : [])
        .filter((t) => t && t.name)
        .map((t) => ({
          n: Number(t.n) || 0,
          disc: Number(t.disc) || 1,
          name: String(t.name),
          ms: Number(t.ms) || 0,
          score: scoreOf(t.score),
        })),
      date: /^\d{4}-\d{2}-\d{2}$/.test(a.date || "") ? a.date : "",
    }));
}

// an album's page colours: its Spotify colour, with black or white text, whichever reads better on it. null without
// one (the page keeps the site's own colours)
export function colorsFor(bg) {
  if (!HEX_RE.test(bg || "")) return null;
  const lin = (i) => {
    const c = parseInt(bg.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return { bg, ink: luminance > 0.179 ? "#000000" : "#ffffff" };
}

// a song's length: "3:41"
export function duration(ms) {
  if (!ms) return "";
  const s = Math.round(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

// an album's Spotify link, the same however it was shared (open.spotify.com/album/<id>, also with intl-xx/ or
// ?si=…), or "" if it isn't one
export function spotifyAlbum(link) {
  const m = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?album\/([A-Za-z0-9]{10,40})(?:[/?#]|$)/.exec(
    (link || "").trim()
  );
  return m ? "https://open.spotify.com/album/" + m[1] : "";
}

// an album's Apple Music link (music.apple.com/<country>/album/<name>/<id>, without ?i= or tracking tags), or ""
export function appleAlbum(link) {
  const m = /^https:\/\/(?:embed\.)?music\.apple\.com\/([a-z]{2})\/album\/(?:([^/?#\s]+)\/)?(\d+)(?:[/?#]|$)/.exec(
    (link || "").trim()
  );
  return m ? `https://music.apple.com/${m[1]}/album/${m[2] ? m[2] + "/" : ""}${m[3]}` : "";
}

// ---------- the song of the day and the set ----------
const TRACK_RE = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/([A-Za-z0-9]{10,40})(?:[/?#]|$)/;
const VIDEO_RE =
  /^https:\/\/(?:(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[&?#/]|$)/;
const trackId = (link) => (TRACK_RE.exec((link || "").trim()) || [])[1] || "";
const videoId = (link) => (VIDEO_RE.exec((link || "").trim()) || [])[1] || "";

// a Spotify song's link, the same however it was shared (open.spotify.com/track/<id>, with intl-xx/ or ?si=…), or ""
export const spotifyTrack = (link) => (trackId(link) ? "https://open.spotify.com/track/" + trackId(link) : "");

// a YouTube video's link, the same whichever way it was shared (youtu.be/<id>, watch?v=<id>, live/<id>…), or ""
export const youtubeVideo = (link) => (videoId(link) ? "https://www.youtube.com/watch?v=" + videoId(link) : "");

// the players' addresses: Spotify's for a song, YouTube's (the one that sets no cookies until it's played) for a video
export const songPlayer = (link) => "https://open.spotify.com/embed/track/" + trackId(link);
export const videoPlayer = (link) => "https://www.youtube-nocookie.com/embed/" + videoId(link);

// /feed's songs of the day, checked: a Map from the day (YYYY-MM-DD) to its Spotify song link
export function daysFrom(stereo) {
  const list = stereo && Array.isArray(stereo.days) ? stereo.days : [];
  const good = list.filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && trackId(d.spotify));
  return new Map(good.map((d) => [d.date, spotifyTrack(d.spotify)]));
}

// /feed's set: its YouTube link, or "" when there's none
export const setFrom = (stereo) => youtubeVideo(stereo && stereo.set && stereo.set.youtube);

// today on this device, YYYY-MM-DD (each visitor's own day, wherever they are)
export const today = () => new Date().toLocaleDateString("en-CA");

// the day and the month, two digits each with a dot between: "2026-12-29" -> "29.12", "2027-01-01" -> "01.01"
export function dayName(iso) {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? m[2] + "." + m[1] : "";
}
