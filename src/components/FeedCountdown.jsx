// the countdown on the feed page while it's in development: days, hours, minutes and seconds left, each
// a React Bits Counter whose digits roll over. the page itself (pages/feed) opens the feed when it reaches 0.
import { Fragment, useEffect, useState } from "react";
import Counter from "./react-bits/Counter.jsx";

const UNITS = [
  ["d", "days"],
  ["h", "hours"],
  ["m", "minutes"],
  ["s", "seconds"],
];

// digit size: shrinks with the screen so all eight tiles fit on a phone
const SIZE = "clamp(1.5rem, 6.6vw, 3.4rem)";

function split(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(t / 86400), h: Math.floor((t % 86400) / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 };
}

export default function FeedCountdown({ opensAt }) {
  const target = Date.parse(opensAt);
  const [left, setLeft] = useState(() => target - Date.now());

  useEffect(() => {
    const id = setInterval(() => setLeft(target - Date.now()), 250);
    return () => clearInterval(id);
  }, [target]);

  const parts = split(left);
  return (
    <div className="fc" role="timer">
      {UNITS.map(([key, label], i) => (
        <Fragment key={key}>
          {i > 0 && (
            <span className="fc-sep" aria-hidden="true" style={{ fontSize: SIZE }}>
              :
            </span>
          )}
          <span className="fc-unit">
            {/* each digit sits on its own tile (styled in pages/feed); the tile clips the rolling digits, so no fade */}
            <Counter value={parts[key]} minDigits={2} fontSize={SIZE} fontWeight={700} gap={6} padding={16} fade={0} />
            <span className="fc-label">{label}</span>
          </span>
        </Fragment>
      ))}
    </div>
  );
}
