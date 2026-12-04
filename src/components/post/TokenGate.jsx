// the admin page, signed out: a coin, floating. tap it and it spins, and the token and api fields open under it.
// a wrong token shakes them; the right one sends the coin up and away, and the admin page opens. after the token is
// removed (arriving), the coin drops back in from the top and waits to be tapped again.
import { useEffect, useRef, useState } from "react";
import { url } from "../../lib/url";

const COIN = url("images/Coin_MK8_artwork.webp");

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="13 6 19 12 13 18" />
    </svg>
  );
}

export default function TokenGate({ api: savedApi, checking, arriving, onUnlock, onOpen }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [api, setApi] = useState(savedApi || "");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const spinRef = useRef(null);
  const tokenRef = useRef(null);

  useEffect(() => {
    if (open) tokenRef.current.focus({ preventScroll: true });
  }, [open]);

  const tap = () => {
    if (checking || leaving) return;
    const spin = spinRef.current;
    if (spin.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      spin.animate([{ transform: "rotateY(0)" }, { transform: "rotateY(360deg)" }], { duration: 700, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    }
    setOpen((o) => !o);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy || leaving) return;
    const next = { api: api.trim().replace(/\/+$/, ""), token: token.trim() };
    if (!next.api || !next.token) return setShake(true);
    setBusy(true);
    if (await onUnlock(next)) {
      setLeaving(true);
      setTimeout(onOpen, 700);
    } else {
      setBusy(false);
      setShake(true);
    }
  };

  return (
    <div className="pa-gate" data-arriving={arriving ? "" : undefined} data-open={open ? "" : undefined} data-leaving={leaving ? "" : undefined} data-busy={busy || checking ? "" : undefined}>
      <button type="button" className="pa-coin" aria-label="sign in" aria-expanded={open} onClick={tap}>
        <span className="pa-coin-float">
          <span ref={spinRef} className="pa-coin-spin">
            <img src={COIN} alt="" draggable={false} />
          </span>
        </span>
        <span className="pa-coin-shadow" aria-hidden="true" />
      </button>

      <div className="pa-gate-drawer">
        <form
          className="pa-gate-form"
          data-shake={shake ? "" : undefined}
          onAnimationEnd={(e) => e.target === e.currentTarget && setShake(false)}
          onSubmit={submit}
          inert={!open}
        >
          <input
            ref={tokenRef}
            type="password"
            name="token"
            placeholder="token"
            autoComplete="current-password"
            spellCheck={false}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <input
            type="url"
            name="api"
            placeholder="api"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={api}
            onChange={(e) => setApi(e.target.value)}
          />
          <button type="submit" className="pa-gate-go" aria-label="enter" disabled={busy}>
            <ArrowIcon />
          </button>
        </form>
      </div>
    </div>
  );
}
