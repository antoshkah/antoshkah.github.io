// searching Apple Music from /post's album editor, so an album's link doesn't have to be found in the app and pasted.
// it uses Apple's public search (the iTunes Search API): no key, and it answers the browser directly, so the api
// isn't involved. Apple allows about 20 searches a minute, plenty when a search waits for a pause in the typing.
import { appleAlbum } from "../feed/stereo-albums.js";

const SEARCH = "https://itunes.apple.com/search";

// the storefront to search: the country of an Apple Music link already saved, else the browser's region
export function storefront(links) {
  for (const link of links) {
    const m = /^https:\/\/(?:embed\.)?music\.apple\.com\/([a-z]{2})\//.exec((link || "").trim());
    if (m) return m[1];
  }
  const region = /-([a-z]{2})$/i.exec(navigator.language || "");
  return region ? region[1].toLowerCase() : "us";
}

// albums for a search, best match first: [{ id, name, artist, year, cover, link }]. a storefront Apple doesn't know
// (the browser's region can be one) answers 400, and the US one is searched instead
export async function searchAppleAlbums(term, country, signal) {
  // no media=music: with it, Apple answers an iPhone with a redirect to the Music app (musics://) instead of the
  // results, so the search fails there. entity=album alone gives the same albums
  const ask = (c) => {
    const query = new URLSearchParams({ term, country: c, entity: "album", limit: "8" });
    return fetch(SEARCH + "?" + query, { signal });
  };
  let res = await ask(country);
  if (!res.ok && country !== "us") res = await ask("us");
  if (!res.ok) throw new Error("search failed (" + res.status + ")");
  const { results = [] } = await res.json();
  const seen = new Set();
  return results
    .filter((r) => r.collectionViewUrl && !seen.has(r.collectionId) && seen.add(r.collectionId))
    .map((r) => ({
      id: r.collectionId,
      name: r.collectionName,
      artist: r.artistName,
      year: (r.releaseDate || "").slice(0, 4),
      cover: r.artworkUrl100 || r.artworkUrl60 || "",
      link: appleAlbum(r.collectionViewUrl), // without Apple's tracking tag
    }))
    .filter((r) => r.link);
}

// an album from its Apple Music link, asked of Apple straight from the browser, like the search: Apple can turn away
// requests from cloud servers such as the api's (Cloudflare's), but answers a phone or a computer. gives
// { title, artist, year, cover, tracks } with every song in order ({ n, disc, name, ms }), the cover at 1000 × 1000
// (Apple's artwork addresses name their size). throws with what went wrong
export async function lookupAppleAlbum(link, signal) {
  const m = /^https:\/\/music\.apple\.com\/([a-z]{2})\/album\/(?:[^/?#\s]+\/)?(\d+)$/.exec(appleAlbum(link));
  if (!m) throw new Error("that isn't an Apple Music album link");
  const query = new URLSearchParams({ id: m[2], entity: "song", limit: "200", country: m[1] });
  const res = await fetch("https://itunes.apple.com/lookup?" + query, { signal });
  if (!res.ok) throw new Error("Apple answered " + res.status);
  const results = (await res.json()).results || [];
  const album = results.find((r) => r.wrapperType === "collection");
  if (!album) throw new Error("Apple has no such album in its " + m[1].toUpperCase() + " store");
  return {
    title: album.collectionName || "",
    artist: album.artistName || "",
    year: (album.releaseDate || "").slice(0, 4),
    cover: (album.artworkUrl100 || "").replace(/\/\d+x\d+bb\.(jpg|png|webp)$/, "/1000x1000bb.jpg"),
    tracks: results
      .filter((r) => r.wrapperType === "track" && r.trackName)
      .sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0))
      .map((r) => ({ n: r.trackNumber || 0, disc: r.discNumber || 1, name: r.trackName, ms: r.trackTimeMillis || 0 })),
  };
}
