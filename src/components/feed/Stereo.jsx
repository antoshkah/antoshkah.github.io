// stereo: pick a genre on a React Bits OptionWheel and its one song plays on a spinning disc, ringed by a
// visualiser that moves with the sound.
//
// sound: a song with a `src` plays that audio file. a song without one (all of them for now: the music source
// isn't chosen yet, see stereo-tracks.js) plays a short synth loop made right here in the browser, so the player
// can be tried as it will work.
import { useCallback, useEffect, useRef, useState } from "react";
import OptionWheel from "../react-bits/OptionWheel.jsx";
import { GENRES } from "./stereo-tracks.js";

const LOOP_SECONDS = 30; // length of a placeholder song
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- the placeholder synth: a bassline, a kick on every beat and a soft hat ----------
function makeSynth(ctx, out, cfg) {
  const step = 60 / cfg.bpm / 2; // eighth notes
  let timer = 0;
  let next = 0;
  let n = 0;
  let noise = null;

  function note(at, semis) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = cfg.wave;
    osc.frequency.value = cfg.root * Math.pow(2, semis / 12);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, at);
    filter.frequency.exponentialRampToValueAtTime(260, at + step * 0.9);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.22, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + step * 0.95);
    osc.connect(filter).connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + step);
  }

  function kick(at) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(140, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.14);
    gain.gain.setValueAtTime(0.7, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + 0.32);
  }

  function hat(at) {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = noise;
    filter.type = "highpass";
    filter.frequency.value = 7000;
    gain.gain.setValueAtTime(0.08, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
    src.connect(filter).connect(gain).connect(out);
    src.start(at);
  }

  return {
    // from: seconds into the loop
    start(from) {
      n = Math.floor(from / step);
      next = ctx.currentTime + 0.05;
      const tick = () => {
        while (next < ctx.currentTime + 0.12) {
          note(next, cfg.steps[n % cfg.steps.length]);
          if (n % 2 === 0) kick(next);
          else hat(next);
          next += step;
          n += 1;
        }
      };
      tick();
      timer = setInterval(tick, 25);
    },
    stop() {
      clearInterval(timer);
    },
  };
}

// ---------- the player ----------
export default function Stereo() {
  const [genreIndex, setGenreIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(LOOP_SECONDS);
  const [narrow, setNarrow] = useState(() => matchMedia("(max-width: 720px)").matches);

  const genre = GENRES[genreIndex];
  const song = genre.song;

  // audio graph: source → analyser → speakers. made on the first play (browsers only allow sound after a tap)
  const audio = useRef({ ctx: null, analyser: null, gain: null, el: null, synth: null, synthStart: 0, synthFrom: 0 });
  const canvasRef = useRef(null);
  const stateRef = useRef({ genre, playing });
  stateRef.current = { genre, playing };

  useEffect(() => {
    const mq = matchMedia("(max-width: 720px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const stopAll = useCallback(() => {
    const a = audio.current;
    if (a.synth) {
      a.synth.stop();
      a.synthFrom += a.ctx.currentTime - a.synthStart;
      a.synth = null;
    }
    if (a.el) a.el.pause();
  }, []);

  // the song is over: back to the start, stopped
  const finish = useCallback(() => {
    stopAll();
    audio.current.synthFrom = 0;
    setTime(0);
    setPlaying(false);
  }, [stopAll]);

  const ensureGraph = useCallback(() => {
    const a = audio.current;
    if (a.ctx) return a;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    a.ctx = new Ctx();
    a.analyser = a.ctx.createAnalyser();
    a.analyser.fftSize = 256;
    a.analyser.smoothingTimeConstant = 0.82;
    a.gain = a.ctx.createGain();
    a.gain.gain.value = 0.8;
    a.gain.connect(a.analyser).connect(a.ctx.destination);
    a.el = new Audio();
    a.el.crossOrigin = "anonymous"; // the visualiser can only read audio served with CORS
    a.el.preload = "metadata";
    a.ctx.createMediaElementSource(a.el).connect(a.gain);
    a.el.addEventListener("timeupdate", () => setTime(a.el.currentTime));
    a.el.addEventListener("loadedmetadata", () => setDuration(a.el.duration || LOOP_SECONDS));
    a.el.addEventListener("ended", () => finishRef.current());
    return a;
  }, []);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // play the current genre's song from `from` seconds
  const play = useCallback(
    (from = 0) => {
      const a = ensureGraph();
      a.ctx.resume();
      stopAll();
      const { genre } = stateRef.current;
      if (genre.song.src) {
        if (a.el.src !== genre.song.src) a.el.src = genre.song.src;
        a.el.currentTime = from;
        a.el.play().catch((e) => console.warn("couldn't play", e));
      } else {
        a.synth = makeSynth(a.ctx, a.gain, genre.synth);
        a.synthFrom = from;
        a.synthStart = a.ctx.currentTime;
        a.synth.start(from);
        setDuration(LOOP_SECONDS);
      }
      setPlaying(true);
    },
    [ensureGraph, stopAll]
  );

  const pause = useCallback(() => {
    stopAll();
    setPlaying(false);
  }, [stopAll]);

  // another genre on the wheel: its song starts from the beginning (straight away if music was playing)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    audio.current.synthFrom = 0;
    setTime(0);
    if (stateRef.current.playing) play(0);
  }, [genreIndex, play]);

  // leaving stereo stops the music
  useEffect(
    () => () => {
      stopAll();
      audio.current.ctx && audio.current.ctx.close();
    },
    [stopAll]
  );

  // the placeholder's clock, and stopping when it ends
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const a = audio.current;
      if (!a.synth) return;
      const t = a.synthFrom + (a.ctx.currentTime - a.synthStart);
      if (t >= LOOP_SECONDS) finishRef.current();
      else setTime(t);
    }, 200);
    return () => clearInterval(id);
  }, [playing]);

  // ---------- the visualiser: bars around the disc, from the music's frequencies ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    let raf = 0;
    let bins = null;
    let phase = 0;

    function draw() {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(box.width * dpr)) {
        canvas.width = Math.round(box.width * dpr);
        canvas.height = Math.round(box.height * dpr);
      }
      const w = canvas.width;
      const h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);
      const a = audio.current;
      const live = stateRef.current.playing;
      const bars = 72;
      if (a.analyser && live) {
        bins = bins || new Uint8Array(a.analyser.frequencyBinCount);
        a.analyser.getByteFrequencyData(bins);
      }
      const cx = w / 2;
      const cy = h / 2;
      const inner = Math.min(w, h) * 0.37;
      const reach = Math.min(w, h) * 0.12;
      phase += 0.004;
      ctx2d.lineCap = "round";
      ctx2d.lineWidth = Math.max(2, Math.min(w, h) * 0.008);
      ctx2d.strokeStyle = stateRef.current.genre.color;
      for (let i = 0; i < bars; i++) {
        // mirror the spectrum so the ring is symmetric, lows at the top
        const k = i < bars / 2 ? i : bars - 1 - i;
        const v = bins && live ? bins[Math.floor((k / (bars / 2)) * bins.length * 0.7)] / 255 : 0;
        const len = 2 + v * reach;
        const ang = (i / bars) * Math.PI * 2 - Math.PI / 2 + phase;
        ctx2d.globalAlpha = 0.35 + v * 0.65;
        ctx2d.beginPath();
        ctx2d.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx2d.lineTo(cx + Math.cos(ang) * (inner + len), cy + Math.sin(ang) * (inner + len));
        ctx2d.stroke();
      }
      ctx2d.globalAlpha = 1;
      if (live && !reducedMotion()) raf = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(raf);
  }, [playing, genreIndex]);

  const seek = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * duration;
    setTime(at);
    audio.current.synthFrom = at;
    if (playing) play(at);
    else if (song.src && audio.current.el) audio.current.el.currentTime = at;
  };

  const fmt = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

  return (
    <div className="fa-stereo" style={{ "--genre": genre.color }}>
      <div className="fa-stereo-wheel">
        <OptionWheel
          items={GENRES.map((g) => g.name)}
          defaultSelected={0}
          onChange={(i) => setGenreIndex(i)}
          textColor="color-mix(in srgb, var(--text) 35%, transparent)"
          activeColor="var(--text)"
          fontSize={narrow ? 1.9 : 3}
          spacing={1.35}
          inset={narrow ? 28 : 64}
          tilt={narrow ? 9 : 6}
        />
      </div>

      <div className="fa-player">
        <div className="fa-disc-wrap">
          <canvas ref={canvasRef} className="fa-viz" aria-hidden="true" />
          <div className="fa-disc" data-playing={playing ? "" : undefined}>
            <div className="fa-disc-label">
              {song.cover ? <img src={song.cover} alt="" /> : <span>{genre.name}</span>}
            </div>
          </div>
        </div>

        <div className="fa-track">
          <p className="fa-track-title">{song.title}</p>
          <p className="fa-track-artist">
            {song.artist}
            {!song.src && <span className="fa-track-note"> · placeholder sound</span>}
          </p>
        </div>

        <div
          className="fa-progress"
          role="slider"
          aria-label="position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
          onClick={seek}
        >
          <div className="fa-progress-fill" style={{ transform: `scaleX(${Math.min(1, time / duration || 0)})` }} />
        </div>
        <div className="fa-times">
          <span>{fmt(time)}</span>
          <span>{fmt(duration)}</span>
        </div>

        <button type="button" className="fa-ctl fa-ctl-main" aria-label={playing ? "pause" : "play"} onClick={() => (playing ? pause() : play(time))}>
          {playing ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5v14M16 5v14" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 4.5v15l13-7.5z" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
