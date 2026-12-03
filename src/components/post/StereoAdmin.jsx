// stereo on the admin page: the same dial and players people see, with the picked genre's name, colour and its
// song's Spotify and Apple Music links editable between the name and the players (which update as a link is
// pasted; a link that isn't one gets a red edge). genres can be added and removed; "save" stores the whole list.
import { useEffect, useState } from "react";
import Stereo from "../feed/Stereo.jsx";
import { appleEmbed, MAX_GENRES, spotifyEmbed } from "../feed/stereo-tracks.js";
import { request } from "./admin-api.js";

const PALETTE = ["#ff8a3d", "#c9a7ff", "#ffd36b", "#5ce1e6", "#9fd18b", "#ff6b8b", "#7aa7ff", "#e0e0e0"];

function LinkField({ label, value, onChange, check }) {
  const v = value.trim();
  const ok = !v || check(v);
  return (
    <label className="pa-field pa-stereo-link">
      <input
        type="url"
        inputMode="url"
        spellCheck={false}
        autoComplete="off"
        value={value}
        placeholder={label}
        aria-label={label + " link"}
        onChange={(e) => onChange(e.target.value)}
        data-bad={ok ? undefined : ""}
      />
    </label>
  );
}

export default function StereoAdmin({ genres: saved, conn, reload }) {
  const [genres, setGenres] = useState(saved);
  const [index, setIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  // a fresh copy from the api (after saving) replaces the local one, unless there are unsaved edits
  useEffect(() => {
    if (!dirty) setGenres(saved);
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = Math.min(index, genres.length - 1);
  const genre = genres[current];

  const edit = (patch) => {
    setGenres((list) => list.map((g, i) => (i === current ? { ...g, ...patch } : g)));
    setDirty(true);
    setStatus("");
  };

  const addGenre = () => {
    if (genres.length >= MAX_GENRES) return;
    const color = PALETTE.find((c) => !genres.some((g) => g.color === c)) || PALETTE[0];
    setGenres((list) => list.concat({ name: "new genre", color, spotify: "", apple: "" }));
    setIndex(genres.length);
    setDirty(true);
  };

  const removeGenre = () => {
    if (genres.length <= 1 || !confirm(`remove "${genre.name}"?`)) return;
    setGenres((list) => list.filter((_, i) => i !== current));
    setIndex(Math.max(0, current - 1));
    setDirty(true);
  };

  const bad = genres.find(
    (g) => !g.name.trim() || (g.spotify.trim() && !spotifyEmbed(g.spotify)) || (g.apple.trim() && !appleEmbed(g.apple))
  );

  const save = async () => {
    if (busy || bad) return;
    setBusy(true);
    setStatus("saving…");
    try {
      await request(conn, "PUT", "/stereo", {
        genres: genres.map((g) => ({ name: g.name.trim(), color: g.color, spotify: g.spotify.trim(), apple: g.apple.trim() })),
      });
      setDirty(false);
      setStatus("saved ✓");
      await reload();
    } catch (e) {
      setStatus("failed: " + e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stereo genres={genres} index={current} onIndex={setIndex}>
      <div className="pa-stereo-edit">
        <div className="pa-stereo-row">
          <label className="pa-field">
            <input type="text" maxLength={24} value={genre.name} placeholder="name" aria-label="name" onChange={(e) => edit({ name: e.target.value })} data-bad={genre.name.trim() ? undefined : ""} />
          </label>
          <label className="pa-field pa-stereo-color">
            <input type="color" value={genre.color} aria-label="colour" onChange={(e) => edit({ color: e.target.value })} />
          </label>
        </div>
        <LinkField label="spotify" value={genre.spotify} onChange={(v) => edit({ spotify: v })} check={(v) => !!spotifyEmbed(v)} />
        <LinkField label="apple music" value={genre.apple} onChange={(v) => edit({ apple: v })} check={(v) => !!appleEmbed(v)} />
        <div className="pa-stereo-actions">
          <button type="button" className="pa-btn pa-btn-small" onClick={addGenre} disabled={genres.length >= MAX_GENRES}>
            + genre
          </button>
          <button type="button" className="pa-btn pa-btn-small" onClick={removeGenre} disabled={genres.length <= 1}>
            remove
          </button>
          <span className="pa-stereo-status" role="status">
            {status}
          </span>
          <button type="button" className="pa-btn pa-btn-small pa-btn-main" onClick={save} disabled={busy || !dirty || !!bad}>
            save
          </button>
        </div>
      </div>
    </Stereo>
  );
}
