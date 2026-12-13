// stereo: the genres in its list, each with one song given as a Spotify link and an Apple Music link. the page
// shows both services' own players for the picked genre.
//
// the real list is set on /post (stereo) and comes with the feed; GENRES is what shows until then (or in demo mode).
// bg is the colour Spotify's player has behind the song, and song and artist are what the list shows beside the
// genre's name: the api reads all three from Spotify and Apple when the list is saved (song and artist also come
// from /post's Apple Music search). without a colour the page is white, like Apple Music's player.
export const GENRES = ["house", "hip-hop", "jazz", "electronic", "lo-fi"].map((name) => ({
  name,
  bg: "",
  song: "",
  artist: "",
  spotify: "",
  apple: "",
}));

export const MAX_GENRES = 1000; // the api refuses more

const HEX_RE = /^#[0-9a-f]{6}$/i;

// the genres the feed came with, or the built-in ones
export function genresFrom(stereo) {
  const list = stereo && Array.isArray(stereo.genres) ? stereo.genres.filter((g) => g && g.name) : [];
  return list.length
    ? list.map((g) => ({
        name: g.name,
        bg: HEX_RE.test(g.bg || "") ? g.bg : "",
        song: g.song || "",
        artist: g.artist || "",
        spotify: g.spotify || "",
        apple: g.apple || "",
      }))
    : GENRES;
}

// the page's colours for a genre: its Spotify colour, or white; and black or white text, whichever reads better on it
export function colorsFor(genre) {
  const bg = HEX_RE.test(genre.bg || "") ? genre.bg : "#ffffff";
  const lin = (i) => {
    const c = parseInt(bg.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return { bg, ink: luminance > 0.179 ? "#000000" : "#ffffff" };
}

// a Spotify share link (open.spotify.com/track/…, also with intl-xx/, or spotify:track:…) -> its player.
// a single song gets the compact player, anything else (album, playlist…) the tall one
export function spotifyEmbed(link) {
  const s = (link || "").trim();
  const m =
    /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/.exec(s) ||
    /^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]{10,40})$/.exec(s);
  if (!m) return null;
  const single = m[1] === "track" || m[1] === "episode";
  return { src: `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator`, height: single ? 152 : 352 };
}

// an Apple Music share link (music.apple.com/<country>/album/<name>/<id>?i=<song id>, or …/song/…) -> its player.
// a single song (an album link with ?i=, or a song link) gets the short player, anything else the tall one
export function appleEmbed(link) {
  let u;
  try {
    u = new URL((link || "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !/^(embed\.)?music\.apple\.com$/.test(u.hostname)) return null;
  const parts = u.pathname.split("/").filter(Boolean); // [country, type, name?, id]
  if (parts.length < 3 || !/^[a-z]{2}$/.test(parts[0]) || !/^(album|song|playlist|music-video|artist)$/.test(parts[1])) return null;
  const song = u.searchParams.get("i");
  const single = parts[1] === "song" || !!song;
  return {
    src: "https://embed.music.apple.com/" + parts.join("/") + (song ? "?i=" + encodeURIComponent(song) : ""),
    height: single ? 175 : 450,
  };
}
