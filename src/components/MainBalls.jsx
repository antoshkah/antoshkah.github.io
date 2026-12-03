// the main page's background: React Bits MetaBalls in the site's text colour, following light / dark mode
// (script.js fires "site-theme-change" whenever the theme is applied).
// - the balls drift over the whole window, and are sized by its shorter side, so a phone and a PC look alike
// - every menu item gets a fixed blob of its own in the same field: the moving balls merge with it as they pass
//   and are pushed off it; the blob grows in with the item as it flies out (it follows the item's opacity)
// - holding (pages/main sends "home-hold" events): the ball under your finger / cursor swells, trembling; at
//   3 seconds it bursts, flinging the other balls away, while the menu's icons fly out of the burst
import { useEffect, useRef, useState } from "react";
import MetaBalls from "./react-bits/MetaBalls.jsx";

const textColour = () => getComputedStyle(document.body).getPropertyValue("--text").trim() || "#1f1f1f";

// the field is `size` units tall; a ball is ~0.5-2 units. scaling by height / shorter side keeps balls the same
// share of the screen whichever way round it is
const BASE_SIZE = 21; // smaller field = bigger balls (30 is React Bits' default)
const BALLS = 8; // fewer, heavier blobs (15 is the default)
const CURSOR_SIZE = 1.8; // the ball under your finger / cursor: about as big as the others (3 is the default)
const fieldSize = () => BASE_SIZE * Math.max(1, innerHeight / Math.max(1, innerWidth));

// the hold: how much the ball under your finger swells by the end of it
const HOLD_MS = 3000;
const GROW = 2.6; // times its normal size
const hold = { start: 0, scale: 1, last: 0 };

// read by MetaBalls every frame: the size multiplier for the ball under your finger / cursor
function cursorScale() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - (hold.last || now)) / 1000);
  hold.last = now;
  let target = 1;
  if (hold.start) {
    const p = Math.min(1, (now - hold.start) / HOLD_MS);
    target = 1 + (GROW - 1) * p * p + 0.07 * p * Math.sin(now / 60); // swells faster towards the end, trembling
  }
  hold.scale += (target - hold.scale) * (1 - Math.exp(-(hold.start ? 12 : 7) * dt));
  return hold.scale;
}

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
  const control = useRef(null); // MetaBalls fills it with { burst(x, y) }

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
    const onHold = (e) => {
      const { phase, x, y } = e.detail || {};
      if (phase === "start") hold.start = performance.now();
      else if (phase === "cancel") hold.start = 0;
      else if (phase === "open") {
        // the swollen ball pops: it shrinks to a drop at once (and eases back), and everything near it flies off
        hold.start = 0;
        hold.scale = 0.3;
        if (control.current) control.current.burst(x, y);
      }
    };
    update(); // the saved theme may have been applied before this mounted
    window.addEventListener("home-hold", onHold);
    window.addEventListener("site-theme-change", update);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("site-theme-change", update);
      window.removeEventListener("resize", resize);
      window.removeEventListener("home-hold", onHold);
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
      cursorScale={cursorScale}
      controlRef={control}
      clickBurst={false}
    />
  );
}
