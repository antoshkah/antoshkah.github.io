// stereo: pick a genre on a React Bits OptionWheel; its one song shows in both Spotify's and Apple Music's own
// players (embedded from their sites). people signed in to a service hear the whole song there, everyone else a
// short preview.
//
// the admin page (/post) uses this same layout: it passes the genre index in (index / onIndex) and its edit fields
// as children, which go between the genre's name and the players.
import { useState } from "react";
import OptionWheel from "../react-bits/OptionWheel.jsx";
import { appleEmbed, spotifyEmbed } from "./stereo-tracks.js";
import { useMedia } from "./hooks.js";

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

export default function Stereo({ genres, index, onIndex, children }) {
  const narrow = useMedia("(max-width: 720px)");
  const [own, setOwn] = useState(0);
  const current = Math.min(index ?? own, genres.length - 1);
  const pick = onIndex || setOwn;
  const genre = genres[current];

  return (
    <div className="fa-stereo" style={{ "--genre": genre.color }}>
      <div className="fa-stereo-wheel">
        <OptionWheel
          key={genres.length} // a genre added or removed: a fresh wheel (it only reads where to start once)
          items={genres.map((g) => g.name)}
          defaultSelected={current}
          onChange={pick}
          textColor="color-mix(in srgb, var(--text) 35%, transparent)"
          activeColor="var(--text)"
          fontSize={narrow ? 1.9 : 3}
          spacing={1.35}
          inset={narrow ? 28 : 64}
          tilt={narrow ? 9 : 6}
        />
      </div>

      <div className="fa-stereo-side">
        <h2 className="fa-stereo-name">{genre.name}</h2>
        {children}
        <Players genre={genre} />
      </div>
    </div>
  );
}
