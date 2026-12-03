// moments: one React Bits FlexCarousel per year, newest year first. a card's cover is the moment's cover
// (a video's poster); tapping the card in the middle opens the moment.
import { useEffect, useMemo, useState } from "react";
import FlexCarousel from "../react-bits/FlexCarousel.jsx";

const coverImage = (item) => (item.kind === "video" ? item.poster || "" : item.src || item.thumb);

export default function Moments({ moments, onOpen }) {
  // [{ year, moments }] newest first; moments arrive sorted newest first already
  const years = useMemo(() => {
    const byYear = new Map();
    moments.forEach((m) => {
      const year = m.date.slice(0, 4);
      if (!byYear.has(year)) byYear.set(year, []);
      byYear.get(year).push(m);
    });
    return [...byYear].map(([year, list]) => ({ year, list }));
  }, [moments]);

  if (!moments.length) return <p className="fa-empty">nothing here yet.</p>;

  return (
    <div className="fa-moments">
      {years.map(({ year, list }) => (
        <Year key={year} year={year} list={list} onOpen={onOpen} />
      ))}
    </div>
  );
}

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

function Year({ year, list, onOpen }) {
  const phone = usePhone(); // smaller cards, so the bend of the middle one stays clear of its caption
  // moments without a picture for a cover (a video with no poster) can't be drawn by the carousel: leave them out
  const shown = useMemo(() => list.filter((m) => coverImage(m.cover)), [list]);
  const items = useMemo(
    () =>
      shown.map((m) => ({
        src: coverImage(m.cover),
        alt: m.title || "moment",
        title: m.title || "untitled",
        subtitle: window.Feed ? window.Feed.fmtDate(m.date) + (m.location ? " · " + m.location : "") : m.date,
      })),
    [shown]
  );
  if (!items.length) return null;

  return (
    <section className="fa-year" aria-label={year}>
      <header className="fa-year-head">
        <h2 className="fa-year-title">{year}</h2>
        <span className="fa-year-count">
          {shown.length} {shown.length === 1 ? "moment" : "moments"}
        </span>
      </header>
      <div className="fa-carousel">
        <FlexCarousel
          items={items}
          preset="liquid"
          intro="rise"
          cardHeight={phone ? 0.4 : 0.52}
          gap={14}
          radius={14}
          fit="landscape"
          focusOnClick={false}
          captureWheel={false}
          onSelect={(i) => onOpen(shown[i].id)}
        />
      </div>
    </section>
  );
}
