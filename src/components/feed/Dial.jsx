// a round dial for picking one of a few things (stereo's genres): just the names, curved along a circle, the picked
// one at the top and the others faded. only the top of the circle shows, at the bottom of the screen.
// drag it sideways to turn it (it snaps, a flick keeps it going a little, and any real swipe moves on at least one
// name). tap a name, or use the mouse wheel or the arrow keys, to step. onChange fires once the dial settles, not
// while it turns.
import { useEffect, useId, useRef, useState } from "react";

const SIZE = 200; // the svg's own units
const C = SIZE / 2; // the centre
const R = 78; // the circle the names sit on
const GAIN = 1.6; // the dial turns this much faster than the finger moves
const MIN_SWIPE = 24; // px: a drag at least this long always moves on a name

// a point on the ring, clockwise from the top
function at(deg, r = R) {
  const a = (deg * Math.PI) / 180;
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
}

// half a circle centred on deg: the path a name is written along (clockwise, so the letters face outwards)
function arc(deg) {
  const [x1, y1] = at(deg - 90);
  const [x2, y2] = at(deg + 90);
  return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`;
}

const mod = (a, n) => ((a % n) + n) % n;

export default function Dial({ items, index, onChange, label = "pick one" }) {
  const n = Math.max(1, items.length);
  const step = 360 / n;
  const id = useId().replace(/:/g, "");
  const [rot, setRot] = useState(-index * step); // how far the dial is turned, in degrees
  const [dragging, setDragging] = useState(false);
  const ref = useRef(null);
  const drag = useRef(null);
  const rotRef = useRef(rot);
  rotRef.current = rot;
  const wheelAcc = useRef(0);
  const wheelTimer = useRef(0);

  const nearest = (r) => mod(Math.round(-r / step), n);
  const shown = nearest(rot); // the name at the top right now

  // the turn closest to where the dial is that puts item i at the top
  const turnFor = (i, from = rotRef.current) => {
    const base = -i * step;
    return base + 360 * Math.round((from - base) / 360);
  };

  const settle = (i) => {
    setRot(turnFor(i));
    if (i !== index) onChange(i);
  };

  // picked from outside (a genre added, or removed), or the number of items changed: turn to it
  useEffect(() => {
    if (drag.current) return;
    const want = turnFor(index);
    if (Math.abs(rotRef.current - want) > 0.01) setRot(want);
  }, [index, n]); // eslint-disable-line react-hooks/exhaustive-deps

  // how many px of drag turn the dial a degree: a name's share of the ring on screen, divided by GAIN, so a short
  // swipe on a phone is enough to move on a name
  const pxPerDeg = () => {
    const box = ref.current.getBoundingClientRect();
    return ((box.width / SIZE) * R * Math.PI) / 180 / GAIN;
  };

  // a press, a drag, a let-go: shared by the mouse / pen (pointer events) and fingers (touch events)
  const press = (x, y, t) => {
    drag.current = { x, y, rot: rotRef.current, k: pxPerDeg(), moved: false, dx: 0, samples: [[t, rotRef.current]] };
    setDragging(true);
  };

  const slide = (x, y, t) => {
    const d = drag.current;
    if (!d) return;
    d.dx = x - d.x;
    if (!d.moved && Math.hypot(d.dx, y - d.y) < 6) return;
    d.moved = true;
    const r = d.rot + d.dx / d.k;
    d.samples.push([t, r]);
    if (d.samples.length > 6) d.samples.shift();
    setRot(r);
  };

  const release = (x, y, cancelled) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    if (!d.moved && cancelled) return settle(nearest(d.rot)); // taken away before it moved: as it was
    if (!d.moved) {
      // a tap: the name nearest to where it landed
      const box = ref.current.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + (box.width / SIZE) * C;
      const deg = (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
      settle(mod(Math.round((deg - rotRef.current) / step), n));
      return;
    }
    // a flick keeps turning for a moment: where it would end up, snapped to a name
    const [t0, r0] = d.samples[0];
    const [t1, r1] = d.samples[d.samples.length - 1];
    const v = t1 > t0 ? (r1 - r0) / (t1 - t0) : 0; // degrees per ms
    const glide = Math.max(-1.5 * step, Math.min(1.5 * step, v * 160));
    let to = nearest(rotRef.current + glide);
    // a real swipe always moves on at least one name (dragging left brings in the next one)
    if (to === nearest(d.rot) && Math.abs(d.dx) >= MIN_SWIPE) to = mod(nearest(d.rot) + (d.dx < 0 ? 1 : -1), n);
    settle(to);
  };

  // the latest versions, for the touch listeners (added once, below)
  const live = useRef(null);
  live.current = { press, slide, release };

  const onPointerDown = (e) => {
    if (e.pointerType === "touch" || e.button !== 0) return; // fingers: the touch listeners below
    ref.current.setPointerCapture(e.pointerId);
    press(e.clientX, e.clientY, e.timeStamp);
  };
  const onPointerMove = (e) => e.pointerType !== "touch" && slide(e.clientX, e.clientY, e.timeStamp);
  const onPointerUp = (e) => e.pointerType !== "touch" && release(e.clientX, e.clientY, e.type === "pointercancel");

  // fingers: touch events, not pointer events. on iOS (Safari, and the Instagram browser) the page can take a
  // swipe for itself despite touch-action, and the dial then never hears it; a touchmove that's
  // preventDefault()ed can't be taken
  useEffect(() => {
    const el = ref.current;
    const start = (e) => {
      if (e.touches.length !== 1) return; // a second finger: carry on with the first
      e.preventDefault();
      const t = e.touches[0];
      live.current.press(t.clientX, t.clientY, e.timeStamp);
    };
    const move = (e) => {
      if (!drag.current) return;
      e.preventDefault();
      const t = e.touches[0];
      live.current.slide(t.clientX, t.clientY, e.timeStamp);
    };
    const end = (e) => {
      if (e.touches.length) return; // another finger is still down
      const t = e.changedTouches[0];
      live.current.release(t.clientX, t.clientY, e.type === "touchcancel");
    };
    el.addEventListener("touchstart", start, { passive: false });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, []);

  const onKeyDown = (e) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    settle(mod(index + by, n));
  };

  // the mouse wheel / trackpad: one name per notch, a long trackpad swipe a few
  useEffect(() => {
    const el = ref.current;
    const onWheel = (e) => {
      e.preventDefault();
      wheelAcc.current += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (wheelTimer.current) return;
      const tick = () => {
        const acc = wheelAcc.current;
        if (Math.abs(acc) < 30) {
          wheelTimer.current = 0;
          wheelAcc.current = 0;
          return;
        }
        wheelAcc.current = 0;
        el.dispatchEvent(new CustomEvent("dial-step", { detail: Math.sign(acc) }));
        wheelTimer.current = setTimeout(tick, 220);
      };
      wheelTimer.current = setTimeout(tick, 16);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(wheelTimer.current);
    };
  }, []);

  // the wheel's steps, handled with the latest index
  useEffect(() => {
    const el = ref.current;
    const onStep = (e) => settle(mod(index + e.detail, n));
    el.addEventListener("dial-step", onStep);
    return () => el.removeEventListener("dial-step", onStep);
  });

  // names shrink to fit their share of the ring
  const longest = Math.max(4, ...items.map((s) => s.length));
  const room = ((2 * Math.PI * R) / n) * 0.82;
  const fontSize = Math.max(6.5, Math.min(15, room / (longest * 0.6)));

  return (
    <div
      ref={ref}
      className="fa-dial"
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}-o${index}`}
      data-dragging={dragging ? "" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <g className="fa-dial-turn" style={{ transform: `rotate(${rot}deg)` }}>
          {items.map((name, i) => (
            <g key={i}>
              <path id={`${id}-p${i}`} d={arc(i * step)} fill="none" />
              <text className="fa-dial-name" data-on={i === shown ? "" : undefined} fontSize={fontSize} dominantBaseline="central">
                <textPath href={`#${id}-p${i}`} startOffset="50%" textAnchor="middle">
                  {name}
                </textPath>
              </text>
            </g>
          ))}
        </g>
      </svg>
      {/* what screen readers get: a plain list */}
      <ul className="fa-dial-options" role="presentation">
        {items.map((name, i) => (
          <li key={i} id={`${id}-o${i}`} role="option" aria-selected={i === index}>
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}
