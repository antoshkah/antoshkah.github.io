// the main page's background: React Bits Heatwave, coming down from the top of the screen.
// its colours are the site's own: in light mode a few shades of the paper (--bg #e8e3db) a little darker, in dark
// mode a few shades of the near-black a little lighter. they stay close to the background so the name on top
// (in --text) keeps its contrast; main-background.css also clears a soft patch behind the name.
import Heatwave from "./react-bits/Heatwave.jsx";
import { useSiteTheme } from "./feed/hooks.js";
import "./main-background.css";

const PALETTES = {
  light: { colors: ["#cfc4b3", "#b3a48d", "#94826a", "#73624c"], opacity: 1 },
  dark: { colors: ["#24211e", "#3b3732", "#5a544c", "#7d766c"], opacity: 1 },
};

export default function MainBackground() {
  const theme = useSiteTheme();
  const p = PALETTES[theme] || PALETTES.light;
  return (
    <div className="home-bg" aria-hidden="true">
      <Heatwave source="top" colors={p.colors} opacity={p.opacity} fade={0.35} grain={0.15} haze={0.2} />
    </div>
  );
}
