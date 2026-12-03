// archive: a loose album of square photos on a React Bits InfiniteMenu (a sphere you spin).
// tapping the photo in front (or "open") shows it full screen. archive photos can't be liked, only moments can.
import { useMemo } from "react";
import InfiniteMenu from "../react-bits/InfiniteMenu.jsx";

export default function Archive({ photos, theme, narrow }) {
  // the sphere reloads every photo when this list changes, so it must only change when the photos do
  const items = useMemo(() => photos.map((p) => ({ image: p.thumb || p.src, title: "", description: "" })), [photos]);
  const media = useMemo(() => photos.map((p) => ({ kind: "image", src: p.src, thumb: p.thumb, w: p.w, h: p.h })), [photos]);

  if (!photos.length) return <p className="fa-empty">the archive is empty for now.</p>;

  const open = (index) => window.Feed && window.Feed.openLightbox(media, index, "archive");

  // phones get a lower zoom: the camera sits further back, so more of the sphere fits
  return (
    <div className="fa-archive">
      <InfiniteMenu
        items={items}
        count={Math.max(60, Math.min(180, photos.length * 2))}
        zoom={narrow ? 1.05 : 1.65}
        theme={theme}
        grayscale={false}
        dim={0.35}
        autoplay={4}
        onItemClick={(_, index) => open(index)}
        renderInfo={(_, index, moving) => (
          <div className="fa-archive-info" data-moving={moving ? "" : undefined}>
            <span className="fa-archive-count">
              {String(index + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}
            </span>
            <div className="fa-archive-actions">
              <button type="button" className="fa-archive-open" onClick={() => open(index)}>
                open
              </button>
            </div>
          </div>
        )}
      />
    </div>
  );
}
