// stereo's song of the day, over the covers: today's date (the visitor's own day, as "29.12"), and under it that
// day's song in Spotify's player, or "no song for today."; under that, when there is one, the set: a full length
// YouTube video. plain, like the rest of the page. FeedApp passes the days and the set in (stereo-albums.js
// daysFrom, setFrom); /post shows the same players under its fields (post/TodayAdmin.jsx).
import { dayName, songPlayer, today, videoPlayer } from "./stereo-albums.js";

// Spotify's player for one song, its compact size
export function SongPlayer({ link }) {
  return (
    <iframe
      className="fa-day-song"
      src={songPlayer(link)}
      title="the song of the day, on Spotify"
      loading="lazy"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
    />
  );
}

// YouTube's player for the set
export function SetPlayer({ link }) {
  return (
    <div className="fa-day-set">
      <iframe
        src={videoPlayer(link)}
        title="a full length set, on YouTube"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  );
}

export default function Today({ days, set }) {
  const day = today();
  const song = days.get(day);
  return (
    <section className="fa-day" aria-labelledby="fa-day-date">
      <h2 className="fa-day-date" id="fa-day-date">
        <time dateTime={day}>{dayName(day)}</time>
      </h2>
      {song ? <SongPlayer link={song} /> : <p className="fa-day-none">no song for today.</p>}
      {set && <SetPlayer link={set} />}
    </section>
  );
}
