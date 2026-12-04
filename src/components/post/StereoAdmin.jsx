// stereo on the admin page: the same dial and players people see, with the picked genre's name (centred) and two
// buttons above the players: Spotify's and Apple Music's marks. tapping one opens a popup to paste the song's link
// into; its tick saves it, its bin removes it, and either is stored straight away. a mark is faint while its service
// has no link. under them: add a genre, remove this one, and save (for the name, and new or removed genres).
// the page's colour isn't picked here: it's the colour of Spotify's player, which the api reads from Spotify when
// the list is saved. while a link is pasted it's asked for here too, so the page shows it straight away.
import { useEffect, useRef, useState } from "react";
import Stereo from "../feed/Stereo.jsx";
import { appleEmbed, MAX_GENRES, spotifyEmbed } from "../feed/stereo-tracks.js";
import { request } from "./admin-api.js";
import { AddIcon, AppleMusicLogo, SaveIcon, SpotifyLogo, TrashIcon } from "./icons.jsx";

const SERVICES = {
  spotify: { name: "Spotify", Logo: SpotifyLogo, check: (v) => !!spotifyEmbed(v) },
  apple: { name: "Apple Music", Logo: AppleMusicLogo, check: (v) => !!appleEmbed(v) },
};

// a round button holding just an icon; its label is read out and shown on hover
function IconButton({ label, onClick, disabled, children }) {
  return (
    <button
      type="button"
      className="pa-icon-btn"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

// the popup for one service's link: paste, then tick to save or bin to remove
function LinkDialog({ service, value, busy, onSave, onDelete, onClose }) {
  const { name, Logo, check } = SERVICES[service];
  const dlg = useRef(null);
  const [text, setText] = useState(value);
  const v = text.trim();
  const ok = !!v && check(v);

  useEffect(() => {
    dlg.current.showModal();
  }, []);

  return (
    <dialog
      ref={dlg}
      className="pa-dialog pa-link-dialog"
      aria-label={name + " link"}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => e.target === dlg.current && !busy && onClose()}
    >
      <form
        className="pa-link-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok && !busy) onSave(v);
        }}
      >
        <span className="pa-link-logo">
          <Logo />
        </span>
        <label className="pa-field">
          <input
            type="url"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            autoFocus
            value={text}
            placeholder={"paste the " + name + " link"}
            aria-label={name + " link"}
            onChange={(e) => setText(e.target.value)}
            data-bad={!v || ok ? undefined : ""}
          />
        </label>
        <div className="pa-link-actions">
          <IconButton label={"remove the " + name + " link"} onClick={onDelete} disabled={busy || !value}>
            <TrashIcon />
          </IconButton>
          <button type="submit" className="pa-icon-btn" aria-label="save" title="save" disabled={busy || !ok || v === value}>
            <SaveIcon />
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function StereoAdmin({ genres: saved, conn, reload }) {
  const [genres, setGenres] = useState(saved);
  const [index, setIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [linking, setLinking] = useState(null); // the open link popup: "spotify" | "apple" | null

  // a fresh copy from the api (after saving) replaces the local one, unless there are unsaved edits
  useEffect(() => {
    if (!dirty) setGenres(saved);
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = Math.min(index, genres.length - 1);
  const genre = genres[current];
  const latest = useRef(genres);
  latest.current = genres;
  const bgs = useRef(new Map()); // Spotify link -> its colour, once asked

  const edit = (patch) => {
    setGenres((list) => list.map((g, i) => (i === current ? { ...g, ...patch } : g)));
    setDirty(true);
    setStatus("");
  };

  // the picked genre's colour, from its Spotify link: asked for shortly after the link changes (or the dial turns to
  // it). if it's not what's saved, the page takes it; the api reads it again when saving
  const link = genre.spotify.trim();
  useEffect(() => {
    if (!link) {
      if (genre.bg) setGenres((list) => list.map((g, i) => (i === current ? { ...g, bg: "" } : g)));
      return;
    }
    if (!spotifyEmbed(link)) return;
    let live = true;
    const timer = setTimeout(async () => {
      let bg = bgs.current.get(link);
      if (bg === undefined) {
        try {
          bg = (await request(conn, "GET", "/stereo/bg?link=" + encodeURIComponent(link))).bg || "";
        } catch {
          return; // an api from before this existed, or Spotify can't be reached: the colour comes when saving
        }
        bgs.current.set(link, bg);
      }
      if (!live || !bg || !latest.current.some((g) => g.spotify.trim() === link && g.bg !== bg)) return;
      setGenres((list) => list.map((g) => (g.spotify.trim() === link ? { ...g, bg } : g)));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [link, current]); // eslint-disable-line react-hooks/exhaustive-deps

  const addGenre = () => {
    if (genres.length >= MAX_GENRES) return;
    setGenres((list) => list.concat({ name: "new genre", bg: "", spotify: "", apple: "" }));
    setIndex(genres.length);
    setDirty(true);
  };

  const removeGenre = () => {
    if (genres.length <= 1 || !confirm(`remove "${genre.name}"?`)) return;
    setGenres((list) => list.filter((_, i) => i !== current));
    setIndex(Math.max(0, current - 1));
    setDirty(true);
  };

  const badIn = (list) =>
    list.find((g) => !g.name.trim() || (g.spotify.trim() && !spotifyEmbed(g.spotify)) || (g.apple.trim() && !appleEmbed(g.apple)));

  // stores the whole list (the one given, or what's on the page); true if it went through
  const save = async (list = genres) => {
    if (busy) return false;
    if (badIn(list)) {
      setStatus("every genre needs a name");
      return false;
    }
    setBusy(true);
    setStatus("saving…");
    try {
      await request(conn, "PUT", "/stereo", {
        genres: list.map((g) => ({ name: g.name.trim(), bg: g.bg, spotify: g.spotify.trim(), apple: g.apple.trim() })),
      });
      setDirty(false);
      setStatus("saved ✓");
      await reload();
      return true;
    } catch (e) {
      setStatus("failed: " + e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // a link from the popup (or "" to remove it): goes in, and the list is stored straight away
  const setLink = async (service, value) => {
    const list = genres.map((g, i) => (i === current ? { ...g, [service]: value } : g));
    setGenres(list);
    if (await save(list)) setLinking(null);
  };

  return (
    <Stereo genres={genres} index={current} onIndex={setIndex}>
      <div className="pa-stereo-edit">
        <label className="pa-field pa-stereo-name">
          <input type="text" maxLength={24} value={genre.name} placeholder="name" aria-label="name" onChange={(e) => edit({ name: e.target.value })} data-bad={genre.name.trim() ? undefined : ""} />
        </label>

        <div className="pa-stereo-links">
          {Object.entries(SERVICES).map(([key, { name, Logo }]) => (
            <button
              key={key}
              type="button"
              className="pa-service"
              data-set={genre[key].trim() ? "" : undefined}
              aria-label={(genre[key].trim() ? "change the " : "add the ") + name + " link"}
              title={name}
              onClick={() => setLinking(key)}
            >
              <Logo />
            </button>
          ))}
        </div>

        <div className="pa-stereo-actions">
          <IconButton label="add a genre" onClick={addGenre} disabled={genres.length >= MAX_GENRES}>
            <AddIcon />
          </IconButton>
          <IconButton label={`remove "${genre.name}"`} onClick={removeGenre} disabled={genres.length <= 1}>
            <TrashIcon />
          </IconButton>
          <IconButton label="save" onClick={() => save()} disabled={busy || !dirty || !!badIn(genres)}>
            <SaveIcon />
          </IconButton>
        </div>
        <p className="pa-stereo-status" role="status">
          {status}
        </p>
      </div>

      {linking && (
        <LinkDialog
          key={linking + current}
          service={linking}
          value={genre[linking].trim()}
          busy={busy}
          onSave={(v) => setLink(linking, v)}
          onDelete={() => setLink(linking, "")}
          onClose={() => setLinking(null)}
        />
      )}
    </Stereo>
  );
}
