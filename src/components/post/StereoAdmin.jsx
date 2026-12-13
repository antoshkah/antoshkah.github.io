// stereo on the admin page: the same list and players people see (the list shorter, three rows), with the picked
// genre's name (centred) and two buttons above the players: Spotify's and Apple Music's marks. tapping one opens a
// popup to paste the song's link into; its tick saves it, its bin removes it, and either is stored straight away.
// Apple Music's popup also searches: type a song's name instead of a link and tap it in the list under the field
// (apple-search.js). a mark is faint while its service has no link. under them: add a genre, remove this one, and
// save (for the name, the order, and new or removed genres). the arrows either side of the name move the genre one
// row up or down the list.
// the page's colour isn't picked here: it's the colour of Spotify's player, which the api reads from Spotify when
// the list is saved. while a link is pasted it's asked for here too, so the page shows it straight away. the song's
// title and artist, shown in the list, come from Apple's search when a song is picked there, else the api reads
// them from the links when saving.
import { useEffect, useRef, useState } from "react";
import Stereo from "../feed/Stereo.jsx";
import { appleEmbed, MAX_GENRES, spotifyEmbed } from "../feed/stereo-tracks.js";
import { request } from "./admin-api.js";
import { searchApple, storefront } from "./apple-search.js";
import { AddIcon, AppleMusicLogo, DownIcon, SaveIcon, SpotifyLogo, TrashIcon, UpIcon } from "./icons.jsx";

// search: whether the popup also takes a song's name (only Apple Music has a search open to everyone)
const SERVICES = {
  spotify: { name: "Spotify", Logo: SpotifyLogo, check: (v) => !!spotifyEmbed(v), search: false },
  apple: { name: "Apple Music", Logo: AppleMusicLogo, check: (v) => !!appleEmbed(v), search: true },
};

const LINK_RE = /^\s*(https?:|[\w.-]*apple\.com)/i; // typed text that's a link, not a search

// Apple Music's songs for a search, once it's two letters or more and the typing pauses: { songs, note }, the note
// being "searching…", "nothing found" or "search failed". a newer search cancels an older one still on its way
function useAppleSearch(term, country) {
  const [songs, setSongs] = useState([]);
  const [note, setNote] = useState("");
  const on = term.length >= 2;

  useEffect(() => {
    if (!on) {
      setSongs([]);
      setNote("");
      return;
    }
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      setNote("searching…");
      try {
        const found = await searchApple(term, country, stop.signal);
        setSongs(found);
        setNote(found.length ? "" : "nothing found");
      } catch (e) {
        if (e.name === "AbortError") return;
        setSongs([]);
        setNote("search failed");
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [term, country, on]);

  return on ? { songs, note } : { songs: [], note: "" };
}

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

// the popup for one service's link: paste, then tick to save or bin to remove. in Apple Music's, anything typed
// that isn't a link is a search: tapping a song found saves its link (enter takes the first)
function LinkDialog({ service, value, busy, onSave, onDelete, onClose, country }) {
  const { name, Logo, check, search } = SERVICES[service];
  const dlg = useRef(null);
  const [text, setText] = useState(value);
  const v = text.trim();
  const ok = !!v && check(v);
  const term = search && v && !LINK_RE.test(v) ? v : "";
  const { songs, note } = useAppleSearch(term, country);

  const pick = (song) => {
    setText(song.link);
    if (!busy) onSave(song.link, { song: song.name, artist: song.artist });
  };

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
          if (term && songs.length) pick(songs[0]);
          else if (ok && !busy) onSave(v);
        }}
      >
        <span className="pa-link-logo">
          <Logo />
        </span>
        <label className="pa-field">
          {/* a search needs spaces, which the phone's url keyboard doesn't have */}
          <input
            type={search ? "text" : "url"}
            inputMode={search ? "search" : "url"}
            enterKeyHint={search ? "search" : undefined}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            autoFocus
            value={text}
            placeholder={search ? "search a song or paste its link" : "paste the " + name + " link"}
            aria-label={search ? name + " link, or a song to search for" : name + " link"}
            onChange={(e) => setText(e.target.value)}
            data-bad={!v || ok || term ? undefined : ""}
          />
        </label>
        {term.length >= 2 && (
          <div className="pa-search-list">
            {note && (
              <p className="pa-search-note" role="status">
                {note}
              </p>
            )}
            {songs.map((s) => (
              <button key={s.id} type="button" className="pa-search-song" onClick={() => pick(s)} disabled={busy}>
                <img src={s.cover} alt="" width="44" height="44" loading="lazy" />
                <span>
                  <span className="pa-search-name">{s.name}</span>
                  <span className="pa-search-meta">
                    {s.artist} · {s.album}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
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
  const country = storefront(saved.map((g) => g.apple)); // where Apple Music is searched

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
    setGenres((list) => list.concat({ name: "new genre", bg: "", song: "", artist: "", spotify: "", apple: "" }));
    setIndex(genres.length);
    setDirty(true);
  };

  const removeGenre = () => {
    if (genres.length <= 1 || !confirm(`remove "${genre.name}"?`)) return;
    setGenres((list) => list.filter((_, i) => i !== current));
    setIndex(Math.max(0, current - 1));
    setDirty(true);
  };

  // the picked genre swaps places with its neighbour (step -1: up the list, +1: down); the list follows it
  const moveGenre = (step) => {
    const to = current + step;
    if (to < 0 || to >= genres.length) return;
    setGenres((list) => {
      const next = list.slice();
      [next[current], next[to]] = [next[to], next[current]];
      return next;
    });
    setIndex(to);
    setDirty(true);
    setStatus("");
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
        genres: list.map((g) => ({
          name: g.name.trim(),
          bg: g.bg,
          song: g.song,
          artist: g.artist,
          spotify: g.spotify.trim(),
          apple: g.apple.trim(),
        })),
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

  // a link from the popup (or "" to remove it): goes in, and the list is stored straight away. a song picked in
  // Apple's search brings its title and artist; any other change clears them, for the api to read them again from
  // the links when saving (a new Spotify link's colour too, unless it's been asked for already)
  const setLink = async (service, value, info) => {
    const changed = (g) => ({
      ...g,
      [service]: value,
      song: info ? info.song : "",
      artist: info ? info.artist : "",
      bg: service === "spotify" ? bgs.current.get(value.trim()) || "" : g.bg,
    });
    const list = genres.map((g, i) => (i === current ? changed(g) : g));
    setGenres(list);
    if (await save(list)) setLinking(null);
  };

  return (
    <Stereo genres={genres} index={current} onIndex={setIndex} rows={3}>
      <div className="pa-stereo-edit">
        <div className="pa-stereo-row">
          <button type="button" className="pa-move" aria-label="move up" title="move up" onClick={() => moveGenre(-1)} disabled={current === 0}>
            <UpIcon />
          </button>
          <label className="pa-field pa-stereo-name">
            <input type="text" maxLength={24} value={genre.name} placeholder="name" aria-label="name" onChange={(e) => edit({ name: e.target.value })} data-bad={genre.name.trim() ? undefined : ""} />
          </label>
          <button type="button" className="pa-move" aria-label="move down" title="move down" onClick={() => moveGenre(1)} disabled={current === genres.length - 1}>
            <DownIcon />
          </button>
        </div>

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
          onSave={(v, info) => setLink(linking, v, info)}
          onDelete={() => setLink(linking, "")}
          onClose={() => setLinking(null)}
          country={country}
        />
      )}
    </Stereo>
  );
}
