// monologue: only the React Bits Scanner for now, filling the section. what goes on it comes later.
// it moves on its own only: no reaction to the mouse, taps or the page.
import Scanner from "../react-bits/Scanner.jsx";

export default function Monologue({ theme }) {
  const light = theme === "light";
  return (
    <div className="fa-monologue">
      <Scanner
        color1={light ? "#1f1f1f" : "#e8e3db"}
        color2={light ? "#8a7f70" : "#b9ad9c"}
        color3={light ? "#3b3b3b" : "#ffffff"}
        lightMode={light}
        mouseInteraction={false}
        clickEffect="none"
        className="fa-scanner"
      />
      <div className="fa-monologue-text">
        <h2>monologue</h2>
        <p>soon.</p>
      </div>
    </div>
  );
}
