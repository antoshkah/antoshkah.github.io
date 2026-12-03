// a round dial for picking one of a few things (stereo's genres). the names sit on a ring, curved along it, and
// the picked one is at the top, under a small marker. only the top of the ring shows, at the bottom of the screen.
// drag it sideways to turn it (it snaps, and a flick keeps it going a little). tap a name, or use the mouse wheel or
// the arrow keys, to step. onChange fires once the dial settles, not while it turns.
import { useEffect, useId, useRef, useState } from "react";

const SIZE = 200; // the svg's own units
const C = SIZE / 2; // the centre
const R = 78; // the ring the names sit on
const BAND = 13; // half the band's width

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

export default function Dial({ items, index, onChange, label = "pick one", color }) {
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

  // the ring's radius on screen, so a drag of one name's width turns it by one name
  const pxPerDeg = () => {
    const box = ref.current.getBoundingClientRect();
    return ((box.width / SIZE) * R * Math.PI) / 180;
  };

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    ref.current.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, rot: rotRef.current, k: pxPerDeg(), moved: false, samples: [[e.timeStamp, rotRef.current]] };
    setDragging(true);
  };

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.hypot(dx, e.clientY - d.y) < 6) return;
    d.moved = true;
    const r = d.rot + dx / d.k;
    d.samples.push([e.timeStamp, r]);
    if (d.samples.length > 6) d.samples.shift();
    setRot(r);
  };

  const onPointerUp = (e) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    if (!d.moved) {
      // a tap: the name nearest to where it landed
      const box = ref.current.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + (box.width / SIZE) * C;
      const deg = (Math.atan2(e.clientX - cx, cy - e.clientY) * 180) / Math.PI;
      settle(mod(Math.round((deg - rotRef.current) / step), n));
      return;
    }
    // a flick keeps turning for a moment: where it would end up, snapped to a name
    const [t0, r0] = d.samples[0];
    const [t1, r1] = d.samples[d.samples.length - 1];
    const v = t1 > t0 ? (r1 - r0) / (t1 - t0) : 0; // degrees per ms
    const glide = Math.max(-1.5 * step, Math.min(1.5 * step, v * 160));
    settle(nearest(rotRef.current + glide));
  };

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
  const fontSize = Math.max(6.5, Math.min(13, room / (longest * 0.6)));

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
      style={color ? { "--dial": color } : undefined}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle className="fa-dial-band" cx={C} cy={C} r={R} strokeWidth={BAND * 2} />
        <circle className="fa-dial-edge" cx={C} cy={C} r={R + BAND} />
        <circle className="fa-dial-edge" cx={C} cy={C} r={R - BAND} />
        <g className="fa-dial-turn" style={{ transform: `rotate(${rot}deg)` }}>
          {items.map((_, i) => {
            const [x1, y1] = at(i * step + step / 2, R - BAND + 2);
            const [x2, y2] = at(i * step + step / 2, R - BAND + 6);
            return <line key={"t" + i} className="fa-dial-tick" x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}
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
        <path className="fa-dial-marker" d={`M ${C - 4.5} ${C - R - BAND - 7} L ${C + 4.5} ${C - R - BAND - 7} L ${C} ${C - R - BAND - 1.5} Z`} />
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
