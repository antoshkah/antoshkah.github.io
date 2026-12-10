// searching Apple Music from /post's stereo, so a song's link doesn't have to be found in the app and pasted. it uses
// Apple's public search (the iTunes Search API): no key, and it answers the browser directly, so the api isn't
// involved. Apple allows about 20 searches a minute, plenty when a search waits for a pause in the typing.
const SEARCH = "https://itunes.apple.com/search";

// the storefront to search: the country of an Apple Music link already on the list, else the browser's region
export function storefront(links) {
  for (const link of links) {
    const m = /^https:\/\/(?:embed\.)?music\.apple\.com\/([a-z]{2})\//.exec((link || "").trim());
    if (m) return m[1];
  }
  const region = /-([a-z]{2})$/i.exec(navigator.language || "");
  return region ? region[1].toLowerCase() : "us";
}

// songs for a search, best match first: [{ id, name, artist, album, cover, link }]. a storefront Apple doesn't know
// (the browser's region can be one) answers 400, and the US one is searched instead
export async function searchApple(term, country, signal) {
  // no media=music: with it, Apple answers an iPhone with a redirect to the Music app (musics://) instead of the
  // results, so the search fails there. entity=song alone gives the same songs
  const ask = (c) => {
    const query = new URLSearchParams({ term, country: c, entity: "song", limit: "8" });
    return fetch(SEARCH + "?" + query, { signal });
  };
  let res = await ask(country);
  if (!res.ok && country !== "us") res = await ask("us");
  if (!res.ok) throw new Error("search failed (" + res.status + ")");
  const { results = [] } = await res.json();
  const seen = new Set();
  return results
    .filter((r) => r.trackViewUrl && !seen.has(r.trackId) && seen.add(r.trackId))
    .map((r) => {
      const link = new URL(r.trackViewUrl);
      link.searchParams.delete("uo"); // Apple's tracking tag
      return {
        id: r.trackId,
        name: r.trackName,
        artist: r.artistName,
        album: r.collectionName,
        cover: r.artworkUrl100 || r.artworkUrl60 || "",
        link: link.toString(),
      };
    });
}
