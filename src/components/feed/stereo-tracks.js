// stereo: the genres on the wheel, each with one song given as a Spotify link and an Apple Music link. the page
// shows both services' own players for the picked genre.
//
// the real list is set on /post (stereo) and comes with the feed; GENRES is what shows until then (or in demo mode).
export const GENRES = [
  { name: "house", color: "#ff8a3d", spotify: "", apple: "" },
  { name: "hip-hop", color: "#c9a7ff", spotify: "", apple: "" },
  { name: "jazz", color: "#ffd36b", spotify: "", apple: "" },
  { name: "electronic", color: "#5ce1e6", spotify: "", apple: "" },
  { name: "lo-fi", color: "#9fd18b", spotify: "", apple: "" },
];

export const MAX_GENRES = 8; // the api refuses more

// the genres the feed came with, or the built-in ones
export function genresFrom(stereo) {
  const list = stereo && Array.isArray(stereo.genres) ? stereo.genres.filter((g) => g && g.name) : [];
  return list.length ? list.map((g) => ({ name: g.name, color: g.color || "#ff8a3d", spotify: g.spotify || "", apple: g.apple || "" })) : GENRES;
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
