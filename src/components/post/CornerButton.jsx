// a round button in a section's top corner, in the feed's exit glass (a new moment, photos for the archive, a new
// monologue folder or entry)
export default function CornerButton({ label, onClick, theme, children }) {
  return (
    <button type="button" className="fa-exit pa-round pa-corner" data-theme={theme} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}
