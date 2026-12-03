// settings: where the feed api is and the admin token. kept in this browser only
import { useEffect, useRef, useState } from "react";
import { forgetConnection, loadConnection, request, saveConnection } from "./admin-api.js";

export default function Settings({ conn, note, onClose, onChange }) {
  const dlg = useRef(null);
  const [api, setApi] = useState(conn.api);
  const [token, setToken] = useState(conn.token);
  const [result, setResult] = useState("");

  useEffect(() => {
    dlg.current.showModal();
  }, []);

  const typed = () => ({ api: api.trim().replace(/\/+$/, ""), token: token.trim() });

  const test = async () => {
    setResult("testing…");
    try {
      await request(typed(), "GET", "/me");
      setResult("works ✓");
    } catch (e) {
      setResult("failed: " + e.message);
    }
  };

  return (
    <dialog
      ref={dlg}
      className="pa-dialog"
      onClose={onClose}
      onClick={(e) => e.target === dlg.current && dlg.current.close()}
    >
      <form className="pa-form" method="dialog" onSubmit={(e) => e.preventDefault()}>
        <h2 className="pa-subtitle">settings</h2>
        <p className="pa-hint">{note}</p>
        <label className="pa-field">
          <span>feed api</span>
          <input type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://feed-api.you.workers.dev" value={api} onChange={(e) => setApi(e.target.value)} />
        </label>
        <label className="pa-field">
          <span>admin token</span>
          <input type="password" autoComplete="current-password" spellCheck={false} placeholder="the ADMIN_TOKEN secret" value={token} onChange={(e) => setToken(e.target.value)} />
        </label>
        {result && <p className="pa-hint">{result}</p>}
        <div className="pa-actions">
          <button
            type="button"
            className="pa-btn"
            onClick={() => {
              forgetConnection();
              onChange(loadConnection());
            }}
          >
            forget
          </button>
          <button type="button" className="pa-btn" onClick={test}>
            test
          </button>
          <button
            type="button"
            className="pa-btn pa-btn-main"
            onClick={() => {
              saveConnection(typed());
              onChange(loadConnection());
            }}
          >
            save
          </button>
        </div>
      </form>
    </dialog>
  );
}
