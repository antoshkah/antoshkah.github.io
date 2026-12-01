// the main page's background: React Bits MetaBalls in the site's text colour, following light / dark mode
// (script.js fires "site-theme-change" whenever the theme is applied).
// - the balls drift over the whole window, and are sized by its shorter side, so a phone and a PC look alike
// - every menu item gets a fixed blob of its own in the same field: the moving balls merge with it as they pass
//   and are pushed off it; the blob grows in with the item as the menu drops down (it follows the item's opacity)
import { useEffect, useState } from "react";
import MetaBalls from "./react-bits/MetaBalls.jsx";

const textColour = () => getComputedStyle(document.body).getPropertyValue("--text").trim() || "#1f1f1f";

// the field is `size` units tall; a ball is ~0.5-2 units. scaling by height / shorter side keeps balls the same
// share of the screen whichever way round it is
const BASE_SIZE = 21; // smaller field = bigger balls (30 is React Bits' default)
const BALLS = 8; // fewer, heavier blobs (15 is the default)
const CURSOR_SIZE = 1.8; // the ball under your finger / cursor: about as big as the others (3 is the default)
const fieldSize = () => BASE_SIZE * Math.max(1, innerHeight / Math.max(1, innerWidth));

const PAD_X = 14; // px of blob around each menu item, sideways
const PAD_Y = 8; // and above / below

function menuAnchors() {
  const items = document.querySelectorAll("#home-menu [data-blob]");
  const out = [];
  items.forEach((item) => {
    const size = parseFloat(getComputedStyle(item).opacity) || 0;
    if (size <= 0.01) return;
    const target = item.firstElementChild && !item.matches("a") ? item.firstElementChild : item; // the toggle's wrapper -> the button
    const r = target.getBoundingClientRect();
    out.push({
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      rx: r.width / 2 + PAD_X,
      ry: r.height / 2 + PAD_Y,
      size,
    });
  });
  return out;
}

export default function MainBalls() {
  const [colour, setColour] = useState(textColour);
  const [size, setSize] = useState(fieldSize);

  useEffect(() => {
    const update = () => setColour(textColour());
    // only when the width changes (rotating, resizing a window): on phones the address bar sliding in and out
    // changes the height all the time, and resizing on that would make every ball jump
    let width = innerWidth;
    const resize = () => {
      if (innerWidth === width) return;
      width = innerWidth;
      setSize(fieldSize());
    };
    update(); // the saved theme may have been applied before this mounted
    window.addEventListener("site-theme-change", update);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("site-theme-change", update);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <MetaBalls
      color={colour}
      cursorBallColor={colour}
      enableTransparency={true}
      motion="drift"
      ballCount={BALLS}
      speed={0.3}
      animationSize={size}
      clumpFactor={1}
      cursorBallSize={CURSOR_SIZE}
      hoverSmoothness={0.1}
      anchors={menuAnchors}
    />
  );
}
