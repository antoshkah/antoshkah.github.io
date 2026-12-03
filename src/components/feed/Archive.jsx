// archive: a loose album of square photos on a React Bits InfiniteMenu (a sphere you spin).
// tapping the photo in front opens it full screen; it can be liked there and from the heart under the sphere.
import { useMemo } from "react";
import InfiniteMenu from "../react-bits/InfiniteMenu.jsx";
import { countOf, isLiked, setLiked } from "./likes.js";
import PulseHeart from "../react-bits/PulseHeart.jsx";

export default function Archive({ photos, theme, like, narrow }) {
  // the sphere reloads every photo when this list changes, so it must only change when the photos do
  const items = useMemo(() => photos.map((p) => ({ image: p.thumb || p.src, title: "", description: "" })), [photos]);
  const media = useMemo(() => photos.map((p) => ({ kind: "image", key: p.key, src: p.src, thumb: p.thumb, w: p.w, h: p.h })), [photos]);

  if (!photos.length) return <p className="fa-empty">the archive is empty for now.</p>;

  // phones get a lower zoom below: the camera sits further back, so more of the sphere fits
  const open = (index) => window.Feed && window.Feed.openLightbox(media, index, "archive", like);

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
              <PulseHeart
                key={photos[index].key}
                size={18}
                corner={999}
                pillColor="rgba(20, 20, 20, 0.55)"
                textColor="#e8e3db"
                idleColor="#e8e3db"
                defaultLiked={isLiked(photos[index].key)}
                count={countOf(photos[index].key)}
                label="like this photo"
                onChange={(liked) => setLiked(photos[index].key, liked)}
              />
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
