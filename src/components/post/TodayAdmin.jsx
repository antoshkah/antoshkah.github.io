// stereo's song of the day and its set on the admin page, over the covers (StereoAdmin), in the feed's column
// (feed/Today.jsx): a day (today, or one ahead) and a Spotify song link for it, then a YouTube link for the full
// length set. each shows its player once it's saved, with a button to take it away. saving reloads the page's data
// (PUT or DELETE /stereo/days/<date>, PUT /stereo/set).
import { useEffect, useState } from "react";
import { request } from "./admin-api.js";
import { SetPlayer, SongPlayer } from "../feed/Today.jsx";
import { dayName, spotifyTrack, today, youtubeVideo } from "../feed/stereo-albums.js";

export default function TodayAdmin({ conn, reload, days, set }) {
  const [day, setDay] = useState(today);
  const saved = days.get(day) || "";
  const [song, setSong] = useState(saved);
  useEffect(() => setSong(saved), [day, saved]); // another day picked, or a save came back
  const [video, setVideo] = useState(set);
  useEffect(() => setVideo(set), [set]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  const songLink = spotifyTrack(song);
  const videoLink = youtubeVideo(video);
  const which = day === today() ? "today" : dayName(day);

  const save = async (method, path, body, done) => {
    setBusy(true);
    setStatus("");
    try {
      await request(conn, method, path, body);
      await reload();
      setStatus(done);
    } catch (e) {
      setStatus("couldn't save it: " + e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="fa-day pa-day" aria-label="song of the day and the set">
      <label className="pa-field">
        <span>song of the day for</span>
        <input
          type="date"
          value={day}
          min={today()}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          disabled={busy}
        />
      </label>
      <form
        className="pa-day-row"
        onSubmit={(e) => {
          e.preventDefault();
          save("PUT", "/stereo/days/" + day, { spotify: songLink }, "the song for " + which + " is saved");
        }}
      >
        <label className="pa-field">
          <span>a song on Spotify</span>
          <input
            type="url"
            value={song}
            onChange={(e) => setSong(e.target.value)}
            placeholder="https://open.spotify.com/track/…"
            data-bad={song.trim() && !songLink ? "" : undefined}
            disabled={busy}
          />
        </label>
        <button type="submit" className="pa-btn pa-btn-main" disabled={busy || !songLink || songLink === saved}>
          save
        </button>
      </form>
      {saved ? (
        <>
          <SongPlayer link={saved} />
          <button
            type="button"
            className="pa-btn pa-btn-small pa-day-remove"
            disabled={busy}
            onClick={() => save("DELETE", "/stereo/days/" + day, undefined, "no song for " + which + " now")}
          >
            remove the song
          </button>
        </>
      ) : (
        <p className="fa-day-none">no song for {which}.</p>
      )}

      <form
        className="pa-day-row pa-day-gap"
        onSubmit={(e) => {
          e.preventDefault();
          save("PUT", "/stereo/set", { youtube: videoLink }, "the set is saved");
        }}
      >
        <label className="pa-field">
          <span>a full length set on YouTube</span>
          <input
            type="url"
            value={video}
            onChange={(e) => setVideo(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
            data-bad={video.trim() && !videoLink ? "" : undefined}
            disabled={busy}
          />
        </label>
        <button type="submit" className="pa-btn pa-btn-main" disabled={busy || !videoLink || videoLink === set}>
          save
        </button>
      </form>
      {set ? (
        <>
          <SetPlayer link={set} />
          <button
            type="button"
            className="pa-btn pa-btn-small pa-day-remove"
            disabled={busy}
            onClick={() => save("PUT", "/stereo/set", { youtube: "" }, "the set is gone")}
          >
            remove the set
          </button>
        </>
      ) : (
        <p className="fa-day-none">no set yet: it shows under the song once there's one.</p>
      )}

      {status && (
        <p className="pa-hint" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
