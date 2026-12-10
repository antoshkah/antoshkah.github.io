// stereo's genres as a list that scrolls up and down: each row has the genre's name on the left and its song on the
// right (the title in bold, the artist under it). the row in the middle band, between two faint lines, is the
// picked one; the others fade the further they are from it. scrolling snaps a row into the band, and onChange fires
// once the scrolling stops, so the players reload for the row picked, not for every row passed on the way.
// a tap on a row brings it to the middle; with the list focused, the arrow keys (and home / end) step.
// rows: how many rows tall the list is (at most about a third of the screen, feed-app.css .fa-list).
import { useEffect, useId, useRef, useState } from "react";

const ROW = 64; // px, each row's height: feed-app.css's .fa-list-row uses the same
const SETTLE = 140; // ms without scrolling before the row in the band counts as picked

const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

export default function GenreList({ genres, index, onChange, label = "genres", rows = 5 }) {
  const box = useRef(null);
  const timer = useRef(0);
  const picked = useRef(index); // the latest index, for the scroll handler
  picked.current = index;
  const drawn = useRef(false);
  const [near, setNear] = useState(index); // the row in the band right now, while it scrolls
  const id = useId();
  const n = genres.length;
  const clamp = (i) => Math.max(0, Math.min(n - 1, i));

  // the picked row, when it's set from outside (the first draw, or a genre added or removed on /post): brought to
  // the band, straight away the first time. a row that got there by scrolling is already in it
  useEffect(() => {
    const el = box.current;
    setNear(index);
    if (Math.round(el.scrollTop / ROW) !== index) {
      el.scrollTo({ top: index * ROW, behavior: drawn.current ? smooth() : "auto" });
    }
  }, [index, n]);

  useEffect(() => {
    drawn.current = true;
    return () => clearTimeout(timer.current);
  }, []);

  // the band's row shows as picked while the list moves; it's handed on once the list stops
  const onScroll = () => {
    const i = clamp(Math.round(box.current.scrollTop / ROW));
    setNear(i);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => i !== picked.current && onChange(i), SETTLE);
  };

  const go = (i) => box.current.scrollTo({ top: clamp(i) * ROW, behavior: smooth() });

  const onKeyDown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 4, PageUp: -4 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : step != null ? near + step : null;
    if (to == null) return;
    e.preventDefault();
    go(to);
  };

  return (
    <div className="fa-list" style={{ "--fa-list-rows": rows }}>
      <div
        ref={box}
        className="fa-list-scroll"
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={`${id}-${near}`}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
      >
        <div className="fa-list-pad" aria-hidden="true" />
        {genres.map((g, i) => (
          <div
            key={i}
            id={`${id}-${i}`}
            className="fa-list-row"
            role="option"
            aria-selected={i === near}
            data-near={Math.abs(i - near) === 1 ? "" : undefined}
            onClick={() => go(i)}
          >
            <span className="fa-list-name">{g.name}</span>
            <span className="fa-list-song">
              {g.song && <b>{g.song}</b>}
              {g.artist && <span>{g.artist}</span>}
            </span>
          </div>
        ))}
        <div className="fa-list-pad" aria-hidden="true" />
      </div>
    </div>
  );
}
