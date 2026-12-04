// the main page's name, centred. on arrival:
//   1. React Bits StrokeText writes "antoshkah", left to right
//   2. a caret appears after "antosh" and backspaces it, letter by letter, then types "!" after "kah"
//   3. "kah!" settles at its final size and becomes React Bits TechText: its letters can be dragged around (they
//      spring back), tapped (they jump), and a lens sweeps over them while nobody's touching it
// step 2 is drawn here, as an svg of single letters: it starts exactly where StrokeText left each letter, and ends
// exactly where TechText will draw it (worked out with the same canvas measurements TechText makes), so neither
// hand-over shows. the intro plays every time the page loads (with reduced motion on, "kah!" just fades in).
import { useCallback, useEffect, useRef, useState } from "react";
import StrokeText from "./react-bits/StrokeText.jsx";
import TechText from "./react-bits/TechText.jsx";
import "./main-title.css";

const FULL = "antoshkah";
const KEEP = 6; // "antosh" goes, "kah" stays
const BANG = FULL.length; // the "!" letter's id
const END = "kah!";
// the site's font (style.css --font): Inter
const FAMILY = '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, Arial, sans-serif';
const WEIGHT = 700;
const SPACING = -0.02; // letter spacing, in em (TechText's unit; StrokeText takes px)

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new Error("aborted"));
    });
  });

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

// a canvas set up the way TechText sets up its own
let probe = null;
function setFont(size) {
  probe = probe || document.createElement("canvas").getContext("2d");
  probe.font = `${WEIGHT} ${size}px ${FAMILY}`;
  if ("letterSpacing" in probe) probe.letterSpacing = `${SPACING * size}px`;
  probe.textAlign = "left";
  probe.textBaseline = "alphabetic";
  return probe;
}

// where TechText puts `text` at `size` in a w × h box: each letter's x, the pen position after each letter, and
// the baseline (its ink is centred both ways)
function layout(text, size, w, h) {
  const c = setFont(size);
  const m = c.measureText(text);
  const x = (w - (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)) / 2 + m.actualBoundingBoxLeft;
  const baseline = (h - (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)) / 2 + m.actualBoundingBoxAscent;
  let prefix = "";
  const xs = Array.from(text).map((ch) => {
    prefix += ch;
    return x + c.measureText(prefix).width - c.measureText(ch).width;
  });
  return { xs, end: x + m.width, baseline };
}

// the largest size at which `text`'s ink fits in maxW × maxH
function fit(text, maxW, maxH) {
  const m = setFont(100).measureText(text);
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  return Math.min((100 * maxW) / Math.max(w, 1), (100 * maxH) / Math.max(h, 1));
}

function sizesFor(stage) {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  const write = Math.min(200, fit(FULL, w * 0.86, h * 0.28));
  const end = Math.max(write, Math.min(240, fit(END, w * 0.62, h * 0.42))); // "kah!" grows a little at the end
  const cap = setFont(write).measureText("k").actualBoundingBoxAscent;
  return { w, h, write, end, cap };
}

export default function MainTitle() {
  const stageRef = useRef(null);
  const writeRef = useRef(null);
  const abortRef = useRef(null);
  const sizesRef = useRef(null);
  const [sizes, setSizes] = useState(null);
  const [phase, setPhase] = useState("load"); // load → write → edit → tech
  const [letters, setLetters] = useState([]); // { id, ch, x, y, k, state: "in" | "on" | "out" }
  const [caret, setCaret] = useState({ x: 0, y: 0, k: 1, on: false, idle: true });
  const [plain, setPlain] = useState(false); // the outline left by the writing has faded
  const [grow, setGrow] = useState(false); // the last, slower glide to TechText's place
  const [tech, setTech] = useState({ mounted: false, shown: false, skipped: false });
  const [live, setLive] = useState(false);
  const [sweep, setSweep] = useState(false);

  // ---------- start: once the font is in ----------
  useEffect(() => {
    const ctl = new AbortController();
    abortRef.current = ctl;
    const skip = matchMedia("(prefers-reduced-motion: reduce)").matches;
    (async () => {
      try {
        // measured on a canvas, so Inter has to be loaded first (a web font loads only once something asks for it)
        await Promise.race([document.fonts.load(`${WEIGHT} 100px "Inter Variable"`, FULL + "!"), sleep(2500, ctl.signal)]);
      } catch {
        if (ctl.signal.aborted) return;
      }
      const s = sizesFor(stageRef.current);
      sizesRef.current = s;
      setSizes(s);
      if (skip) {
        setTech({ mounted: true, shown: true, skipped: true });
        setPhase("tech");
        setLive(true);
        setSweep(true);
      } else setPhase("write");
    })();
    return () => ctl.abort();
  }, []);

  // ---------- once it's TechText: keep "kah!" sized to the window ----------
  useEffect(() => {
    if (phase !== "tech") return;
    let t = 0;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const s = sizesFor(stageRef.current);
        sizesRef.current = s;
        setSizes(s);
      }, 150);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, [phase]);

  // ---------- 2. the backspacing, after StrokeText has written the name ----------
  const edit = useCallback(async () => {
    const signal = abortRef.current.signal;
    const { w, h, write: fs, end: fs2 } = sizesRef.current;
    const wait = (ms) => sleep(ms, signal);

    // every letter exactly where StrokeText drew it
    const fill = writeRef.current.querySelector(".stroke-text__fill");
    const box = stageRef.current.getBoundingClientRect();
    const m = fill.getScreenCTM();
    setLetters(
      Array.from(FULL).map((ch, i) => {
        const p = new DOMPoint(fill.getStartPositionOfChar(i).x, fill.getStartPositionOfChar(i).y).matrixTransform(m);
        return { id: i, ch, x: p.x - box.left, y: p.y - box.top, k: m.a, state: "on" };
      })
    );
    setPhase("edit");

    // lays the given letters out as TechText would at `size`; the caret goes before letter `at` (or after the last)
    const charOf = (id) => (id === BANG ? "!" : FULL[id]);
    const arrange = (ids, size, at) => {
      const L = layout(ids.map(charOf).join(""), size, w, h);
      const k = size / fs;
      const pos = new Map(ids.map((id, j) => [id, { x: L.xs[j], y: L.baseline, k }]));
      setLetters((list) => list.map((l) => (pos.has(l.id) ? { ...l, ...pos.get(l.id) } : l)));
      if (at != null) setCaret((c) => ({ ...c, x: at < ids.length ? L.xs[at] : L.end, y: L.baseline, k }));
      return pos;
    };

    try {
      await nextFrame();
      setPlain(true);
      await wait(260);

      let ids = Array.from(FULL, (_, i) => i);
      arrange(ids, fs, KEEP); // the caret moves there unseen, then fades in
      await wait(220);
      setCaret((c) => ({ ...c, on: true, idle: true }));
      await wait(720);

      // backspace "antosh", a letter at a time
      setCaret((c) => ({ ...c, idle: false }));
      for (let i = KEEP - 1; i >= 0; i--) {
        ids = ids.filter((id) => id !== i);
        setLetters((list) => list.map((l) => (l.id === i ? { ...l, state: "out" } : l)));
        arrange(ids, fs, i);
        await wait(i === KEEP - 1 ? 130 : 78 + Math.random() * 36);
      }
      setCaret((c) => ({ ...c, idle: true }));
      await wait(460);

      // to the end, and "!"
      arrange(ids, fs, ids.length);
      await wait(360);
      ids = [...ids, BANG];
      const L = layout(ids.map(charOf).join(""), fs, w, h);
      setLetters((list) => [
        ...list.filter((l) => l.state !== "out"),
        { id: BANG, ch: "!", x: L.xs[ids.length - 1], y: L.baseline, k: 1, state: "in" },
      ]);
      setCaret((c) => ({ ...c, idle: false }));
      arrange(ids, fs, ids.length);
      await nextFrame();
      setLetters((list) => list.map((l) => (l.id === BANG ? { ...l, state: "on" } : l)));
      setCaret((c) => ({ ...c, idle: true }));
      await wait(760);

      // 3. the caret goes, "kah!" glides to where TechText draws it, and TechText fades in over it
      setCaret((c) => ({ ...c, on: false }));
      setTech({ mounted: true, shown: false, skipped: false });
      setGrow(true);
      arrange(ids, fs2);
      await wait(980);
      setTech({ mounted: true, shown: true, skipped: false });
      await wait(480);
      setPhase("tech");
      setLive(true);
      await wait(1100);
      setSweep(true);
    } catch {
      // left the page mid-way
    }
  }, []);

  const fs = sizes ? sizes.write : 100;
  const outline = Math.max(1.2, fs * 0.012);

  return (
    <div className="home-title" ref={stageRef} data-live={live ? "" : undefined}>
      {phase === "write" && (
        <div className="home-write" ref={writeRef}>
          <StrokeText
            text={FULL}
            fontSize={fs}
            fontWeight={WEIGHT}
            fontFamily={FAMILY}
            letterSpacing={SPACING * fs}
            strokeColor="currentColor"
            fillColor="currentColor"
            strokeWidth={outline}
            drawDuration={1.1}
            stagger={0.08}
            fillDelay={0.45}
            onComplete={edit}
          />
        </div>
      )}

      {phase === "edit" && sizes && (
        <svg
          className="home-edit"
          viewBox={`0 0 ${sizes.w} ${sizes.h}`}
          width={sizes.w}
          height={sizes.h}
          data-plain={plain ? "" : undefined}
          data-grow={grow ? "" : undefined}
          role="img"
          aria-label={FULL}
        >
          {letters.map((l) => (
            <g key={l.id} className="home-letter" style={{ transform: `translate(${l.x}px, ${l.y}px) scale(${l.k})` }}>
              <text data-state={l.state} fontSize={fs} fontFamily={FAMILY} fontWeight={WEIGHT} strokeWidth={outline}>
                {l.ch}
              </text>
            </g>
          ))}
          <g
            className="home-caret"
            data-on={caret.on ? "" : undefined}
            data-idle={caret.idle ? "" : undefined}
            style={{ transform: `translate(${caret.x}px, ${caret.y}px) scale(${caret.k})` }}
          >
            <rect x={-fs * 0.035} y={-sizes.cap * 1.08} width={fs * 0.07} height={sizes.cap * 1.08 + fs * 0.16} rx={fs * 0.035} />
          </g>
        </svg>
      )}

      {tech.mounted && sizes && (
        <div className="home-tech" data-shown={tech.shown ? "" : undefined} data-skipped={tech.skipped ? "" : undefined}>
          <TechText
            text={END}
            fontFamily={FAMILY}
            fontWeight={WEIGHT}
            fontSize={sizes.end}
            letterSpacing={SPACING}
            sweep={sweep}
            draggable={live}
            clickKick={live}
          />
        </div>
      )}
    </div>
  );
}
