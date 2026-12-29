// the box under stereo's albums: "recommend an album?". anyone can send one, anonymously: one field saying what the
// album is, in their own words, with the send button inside it. FeedApp passes in send, which posts it to the api
// (POST /stereo/recommendations), and /post lists what came in (post/Recommendations.jsx). once it's sent, a thank
// you, and a way to send another.
import { useState } from "react";

export default function Recommend({ send }) {
  const [album, setAlbum] = useState("");
  const [status, setStatus] = useState({ state: "idle" }); // idle | sending | sent | failed (with why)
  const [again, setAgain] = useState(false); // back from "thanks": the field takes the focus

  const sending = status.state === "sending";
  const ready = album.trim() && !sending;
  const submit = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setStatus({ state: "sending" });
    try {
      await send({ album: album.trim() });
      setAlbum("");
      setStatus({ state: "sent" });
    } catch (err) {
      setStatus({ state: "failed", why: err.message });
    }
  };

  return (
    <form className="fa-recommend" onSubmit={submit} aria-labelledby="fa-recommend-title" aria-busy={sending}>
      <h2 id="fa-recommend-title">recommend an album?</h2>
      {status.state === "sent" ? (
        <p className="fa-recommend-note" role="status">
          thanks, it's on the list.{" "}
          <button
            type="button"
            className="fa-recommend-again"
            onClick={() => {
              setAgain(true);
              setStatus({ state: "idle" });
            }}
          >
            recommend another
          </button>
        </p>
      ) : (
        <>
          {/* the album, with the send button inside the field at its end */}
          <div className="fa-recommend-field">
            <input
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              placeholder="the album, and who it's by"
              aria-label="the album, and who it's by"
              maxLength={200}
              autoComplete="off"
              enterKeyHint="send"
              autoFocus={again}
              required
              disabled={sending}
            />
            <button type="submit" className="fa-recommend-send" disabled={!ready}>
              send
            </button>
          </div>
          {status.state === "failed" && (
            <p className="fa-recommend-note" role="alert">
              {status.why}
            </p>
          )}
        </>
      )}
    </form>
  );
}
