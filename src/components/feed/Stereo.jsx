// stereo: pick a genre in the list at the bottom (GenreList.jsx: its name, and its song and artist, scrolled up and
// down); its one song shows above it, in both Spotify's and Apple Music's own players (embedded from their sites).
// people signed in to a service hear the whole song there, everyone else a short preview.
// the page takes the colour Spotify's player has behind the song (white when there's no Spotify link, like Apple
// Music's player), and its text turns black or white to read on it.
//
// the admin page (/post) uses this same layout: it passes the genre index in (index / onIndex), its edit fields as
// children, which go above the players, and a shorter list (rows).
import { useState } from "react";
import GenreList from "./GenreList.jsx";
import { appleEmbed, colorsFor, spotifyEmbed } from "./stereo-tracks.js";

// the two players for one genre; a service without a link is left out
export function Players({ genre }) {
  const spotify = spotifyEmbed(genre.spotify);
  const apple = appleEmbed(genre.apple);
  if (!spotify && !apple) return <p className="fa-players-empty">no song here yet.</p>;
  return (
    <div className="fa-players">
      {spotify && (
        <iframe
          key={spotify.src}
          className="fa-embed"
          title={genre.name + " on Spotify"}
          src={spotify.src}
          height={spotify.height}
          loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        />
      )}
      {apple && (
        <iframe
          key={apple.src}
          className="fa-embed fa-embed-apple"
          title={genre.name + " on Apple Music"}
          src={apple.src}
          height={apple.height}
          loading="lazy"
          allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write"
          sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
        />
      )}
    </div>
  );
}

export default function Stereo({ genres, index, onIndex, rows = 5, children }) {
  const [own, setOwn] = useState(0);
  const current = Math.min(index ?? own, genres.length - 1);
  const pick = onIndex || setOwn;
  const genre = genres[current];
  const { bg, ink } = colorsFor(genre);

  return (
    <div className="fa-stereo" style={{ "--bg": bg, "--text": ink }}>
      <div className="fa-stereo-side">
        {children}
        <Players genre={genre} />
      </div>

      <GenreList genres={genres} index={current} onChange={pick} label="genres" rows={rows} />
    </div>
  );
}
