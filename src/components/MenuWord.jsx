// a word in the main page's menu: React Bits GradientText, in the theme's colours (the same warm browns as the
// Heatwave background, MainBackground.jsx), from the text colour through the waves' darkest shade and back
import GradientText from "./react-bits/GradientText.jsx";
import { useSiteTheme } from "./feed/hooks.js";

const PALETTES = {
  light: ["#1f1f1f", "#73624c", "#b3a48d", "#4a4036"],
  dark: ["#e8e3db", "#9c9284", "#5d574f", "#cfc6b8"],
};

export default function MenuWord({ label }) {
  const theme = useSiteTheme();
  return (
    <GradientText colors={PALETTES[theme] || PALETTES.light} animationSpeed={6}>
      {label}
    </GradientText>
  );
}
