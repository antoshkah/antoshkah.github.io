// moments: one year at a time, as a React Bits FlexCarousel. the year is the title and a dropdown: tapping it
// lists every year there are moments for. picking another rolls the number over to the new year while the
// carousel fades out and the new year's fades in. a card's cover is the moment's cover (a video's poster);
// tapping the card in the middle opens the moment.
import { useEffect, useMemo, useRef, useState } from "react";
import FlexCarousel from "../react-bits/FlexCarousel.jsx";
import Placeholder from "./Placeholder.jsx";

const coverImage = (item) => (item.kind === "video" ? item.poster || "" : item.src || item.thumb);
const FADE_MS = 380; // the old year's carousel fading out, before the new one comes in

function usePhone() {
  const query = "(max-width: 600px)";
  const [phone, setPhone] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setPhone(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

// the year, digit by digit: digits that change roll over (up to a newer year, down to an older one), like a counter
function RollingYear({ year, from }) {
  const up = !from || year > from;
  return (
    <span className="fa-year-title" aria-hidden="true">
      {year.split("").map((digit, i) => {
        const old = from ? from[i] : digit;
        if (old === digit) return <span key={i} className="fa-digit">{digit}</span>;
        return (
          <span key={year + i} className="fa-digit fa-digit-roll" data-dir={up ? "up" : "down"}>
            <span className="fa-digit-track">
              <span>{up ? old : digit}</span>
              <span>{up ? digit : old}</span>
            </span>
          </span>
        );
      })}
    </span>
  );
}

export default function Moments({ moments, onOpen }) {
  const phone = usePhone(); // smaller cards, so the bend of the middle one stays clear of its caption

  // [{ year, list }] newest first. moments the carousel can't draw (a video with no poster) are left out
  const years = useMemo(() => {
    const byYear = new Map();
    moments.forEach((m) => {
      if (!coverImage(m.cover)) return;
      const year = m.date.slice(0, 4);
      if (!byYear.has(year)) byYear.set(year, []);
      byYear.get(year).push(m);
    });
    return [...byYear].map(([year, list]) => ({ year, list })).sort((a, b) => (a.year < b.year ? 1 : -1));
  }, [moments]);

  const [year, setYear] = useState(null); // the year in the title (null: the newest)
  const [shown, setShown] = useState(null); // the year in the carousel: catches up once the old one has faded
  const [prevYear, setPrevYear] = useState(null); // what the title rolls over from
  const [fading, setFading] = useState(false);
  const [open, setOpen] = useState(false);
  const pickerRef = useRef(null);
  const timer = useRef(0);

  const current = years.find((y) => y.year === year) || years[0];
  const onStage = years.find((y) => y.year === shown) || current;
  const canPick = years.length > 1;

  useEffect(() => () => clearTimeout(timer.current), []);

  // escape, or a tap anywhere else, closes the dropdown
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onDown = (e) => pickerRef.current && !pickerRef.current.contains(e.target) && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const items = useMemo(
    () =>
      onStage
        ? onStage.list.map((m) => ({
            src: coverImage(m.cover),
            alt: m.title || "moment",
            title: m.title || "untitled",
            subtitle: window.Feed ? window.Feed.fmtDate(m.date) + (m.location ? " · " + m.location : "") : m.date,
          }))
        : [],
    [onStage]
  );

  if (!current) return <Placeholder title="moments" />;

  const choose = (y) => {
    setOpen(false);
    if (y === current.year) return;
    setPrevYear(current.year);
    setYear(y);
    setFading(true);
    clearTimeout(timer.current);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = setTimeout(() => {
      setShown(y);
      setFading(false);
    }, reduce ? 0 : FADE_MS);
  };

  return (
    <div className="fa-moments">
      <header className="fa-year-bar">
        <div className="fa-year-picker" ref={pickerRef}>
          <button
            type="button"
            className="fa-year-btn"
            onClick={() => canPick && setOpen((o) => !o)}
            aria-haspopup={canPick ? "listbox" : undefined}
            aria-expanded={canPick ? open : undefined}
            aria-label={canPick ? `${current.year}, choose another year` : current.year}
            disabled={!canPick}
          >
            <RollingYear year={current.year} from={prevYear} />
            {canPick && (
              <svg className="fa-year-chevron" viewBox="0 0 24 24" aria-hidden="true" data-open={open ? "" : undefined}>
                <polyline points="6 9 12 15 18 9" />
              </svg>
            )}
          </button>

          {canPick && (
            <ul
              className="fa-year-menu"
              role="listbox"
              aria-label="years"
              data-open={open ? "" : undefined}
              data-wide={years.length > 6 ? "" : undefined}
            >
              {years.map((y, i) => (
                <li key={y.year} role="none" style={{ "--i": i }}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={y.year === current.year}
                    className="fa-year-opt"
                    tabIndex={open ? 0 : -1}
                    onClick={() => choose(y.year)}
                  >
                    {y.year}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      <div className="fa-stage">
        {/* the old year fades away, then the new one fades in (its own key, so it mounts fresh) */}
        <div
          className="fa-carousel"
          key={onStage.year}
          data-fading={fading ? "" : undefined}
          data-dim={open ? "" : undefined}
          aria-hidden={fading}
        >
          <FlexCarousel
            items={items}
            preset="liquid"
            intro="rise"
            cardHeight={phone ? 0.34 : 0.5}
            gap={14}
            radius={14}
            fit="landscape"
            focusOnClick={false}
            captureWheel={false}
            onSelect={(i) => onOpen(onStage.list[i].id)}
          />
        </div>
      </div>
    </div>
  );
}
