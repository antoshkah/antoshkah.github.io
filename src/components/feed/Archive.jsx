// archive: a loose album of square photos on a React Bits InfiniteMenu (a sphere you spin).
// it's only for looking: photos don't open and can't be liked (only moments' can). tapping a photo turns it to
// the front.
import { useMemo } from "react";
import InfiniteMenu from "../react-bits/InfiniteMenu.jsx";
import Placeholder from "./Placeholder.jsx";

export default function Archive({ photos, theme, narrow }) {
  // the sphere reloads every photo when this list changes, so it must only change when the photos do
  const items = useMemo(() => photos.map((p) => ({ image: p.thumb || p.src, title: "", description: "" })), [photos]);

  if (!photos.length) return <Placeholder title="archive" />;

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
        renderInfo={(_, index) => (
          <div className="fa-archive-info">
            <span className="fa-archive-count">
              {String(index + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}
            </span>
          </div>
        )}
      />
    </div>
  );
}
