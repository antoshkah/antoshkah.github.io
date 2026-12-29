// stereo's recommendations on the admin page, under the grid of covers (StereoAdmin): the albums people sent from the
// box under the feed's albums (feed/Recommend.jsx), anonymously, the newest first, each with the day it came. the
// cross removes one once it's been seen to. only the admin sees these: they come from GET /stereo/recommendations, not
// with the public feed.
import { useEffect, useState } from "react";
import { request } from "./admin-api.js";

// "28 dec", with the year when it isn't this one
function day(ms) {
  const date = new Date(ms);
  const opts = { day: "numeric", month: "short" };
  if (date.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return date.toLocaleDateString("en-GB", opts).toLowerCase();
}

const newestFirst = (a, b) => b.created_at - a.created_at;

export default function Recommendations({ conn }) {
  const [list, setList] = useState(null); // null while it loads
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    request(conn, "GET", "/stereo/recommendations").then(
      (data) => live && setList(data.recommendations || []),
      (e) => live && setError("couldn't load them: " + e.message)
    );
    return () => {
      live = false;
    };
  }, [conn]);

  // gone from the list at once; back in it if the api says no
  const remove = async (rec) => {
    setError("");
    setList((l) => l.filter((r) => r.id !== rec.id));
    try {
      await request(conn, "DELETE", "/stereo/recommendations/" + encodeURIComponent(rec.id));
    } catch (e) {
      setList((l) => [...l, rec].sort(newestFirst));
      setError("couldn't remove it: " + e.message);
    }
  };

  return (
    <section className="pa-recs" aria-labelledby="pa-recs-title">
      <h2 id="pa-recs-title">
        recommended{list && list.length > 0 && <span> · {list.length}</span>}
      </h2>
      {error && (
        <p className="pa-recs-note" role="alert">
          {error}
        </p>
      )}
      {list == null ? (
        !error && <p className="pa-recs-note">loading…</p>
      ) : list.length === 0 ? (
        <p className="pa-recs-note">nothing recommended yet</p>
      ) : (
        <ul>
          {list.map((rec) => (
            <li key={rec.id}>
              <div>
                <b>{rec.album}</b>
                <span>{day(rec.created_at)}</span>
              </div>
              <button type="button" aria-label={"remove " + rec.album} title="remove" onClick={() => remove(rec)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
