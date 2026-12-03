// moments: one year at a time, as a React Bits FlexCarousel. the year is the title: tapping it fades the
// carousel away and lays out every year there are moments for, to pick another. a card's cover is the moment's
// cover (a video's poster); tapping the card in the middle opens the moment.
import { useEffect, useMemo, useState } from "react";
import FlexCarousel from "../react-bits/FlexCarousel.jsx";

const coverImage = (item) => (item.kind === "video" ? item.poster || "" : item.src || item.thumb);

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

  const [year, setYear] = useState(null); // null: the newest
  const [picking, setPicking] = useState(false);
  const current = years.find((y) => y.year === year) || years[0];
  const canPick = years.length > 1;

  // escape closes the year list
  useEffect(() => {
    if (!picking) return;
    const onKey = (e) => e.key === "Escape" && setPicking(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking]);

  const items = useMemo(
    () =>
      current
        ? current.list.map((m) => ({
            src: coverImage(m.cover),
            alt: m.title || "moment",
            title: m.title || "untitled",
            subtitle: window.Feed ? window.Feed.fmtDate(m.date) + (m.location ? " · " + m.location : "") : m.date,
          }))
        : [],
    [current]
  );

  if (!current) return <p className="fa-empty">nothing here yet.</p>;

  const choose = (y) => {
    setYear(y);
    setPicking(false);
  };

  return (
    <div className="fa-moments">
      <header className="fa-year-bar">
        <button
          type="button"
          className="fa-year-btn"
          onClick={() => canPick && setPicking((p) => !p)}
          aria-expanded={canPick ? picking : undefined}
          aria-label={canPick ? `${current.year}, choose another year` : current.year}
          disabled={!canPick}
        >
          <span className="fa-year-title" key={current.year}>
            {current.year}
          </span>
          {canPick && (
            <svg className="fa-year-chevron" viewBox="0 0 24 24" aria-hidden="true" data-open={picking ? "" : undefined}>
              <polyline points="6 9 12 15 18 9" />
            </svg>
          )}
        </button>
        <span className="fa-year-count" data-hidden={picking ? "" : undefined}>
          {current.list.length} {current.list.length === 1 ? "moment" : "moments"}
        </span>
      </header>

      <div className="fa-stage">
        {/* the carousel stays loaded while the years are showing, so going back to the same year is instant */}
        <div className="fa-carousel" data-hidden={picking ? "" : undefined} aria-hidden={picking}>
          <FlexCarousel
            key={current.year}
            items={items}
            preset="liquid"
            intro="rise"
            cardHeight={phone ? 0.34 : 0.5}
            gap={14}
            radius={14}
            fit="landscape"
            focusOnClick={false}
            captureWheel={false}
            onSelect={(i) => onOpen(current.list[i].id)}
          />
        </div>

        <div className="fa-years" data-open={picking ? "" : undefined} aria-hidden={!picking}>
          <p className="fa-years-label">pick a year</p>
          <ul className="fa-years-list">
            {years.map((y, i) => (
              <li key={y.year} style={{ "--i": i }}>
                <button
                  type="button"
                  className="fa-year-opt"
                  data-current={y.year === current.year ? "" : undefined}
                  tabIndex={picking ? 0 : -1}
                  onClick={() => choose(y.year)}
                >
                  <span className="fa-year-opt-year">{y.year}</span>
                  <span className="fa-year-opt-count">
                    {y.list.length} {y.list.length === 1 ? "moment" : "moments"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
