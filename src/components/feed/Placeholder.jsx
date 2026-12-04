// a section with nothing in it yet: the React Bits Scanner filling the section, the section's name in the middle
// and, if given, a line under it. monologue shows it with "soon."; moments and the archive show it, name only,
// while they're empty. it moves on its own only: no reaction to the mouse, taps or the page.
import Scanner from "../react-bits/Scanner.jsx";
import { useSiteTheme } from "./hooks.js";

export default function Placeholder({ title, note }) {
  const light = useSiteTheme() === "light";
  return (
    <div className="fa-placeholder">
      <Scanner
        color1={light ? "#1f1f1f" : "#e8e3db"}
        color2={light ? "#8a7f70" : "#b9ad9c"}
        color3={light ? "#3b3b3b" : "#ffffff"}
        lightMode={light}
        mouseInteraction={false}
        clickEffect="none"
        className="fa-scanner"
      />
      <div className="fa-placeholder-text">
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </div>
    </div>
  );
}
