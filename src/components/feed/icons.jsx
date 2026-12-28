// the feed's nav icons: line drawings on a 24 × 24 grid in the text colour, drawn like the exit icon in FeedApp.jsx
const Line = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

// moments: a circle inside a square, the square's corners sharp (90°, not rounded)
export const MomentsIcon = () => (
  <Line>
    <rect x="3.5" y="3.5" width="17" height="17" strokeLinejoin="miter" />
    <circle cx="12" cy="12" r="4.6" />
  </Line>
);

// archive: an office archive box, its lid on top and a handle slot in front
export const ArchiveIcon = () => (
  <Line>
    <rect x="2.5" y="3.5" width="19" height="5" rx="1.2" />
    <path d="M4.5 8.5v10.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5" />
    <path d="M9.5 12.5h5" />
  </Line>
);

// stereo: a vinyl record, with its label, its hole and a groove catching the light
export const StereoIcon = () => (
  <Line>
    <circle cx="12" cy="12" r="9.5" />
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="0.4" fill="currentColor" />
    <path d="M12 5.6a6.4 6.4 0 0 1 6.4 6.4" />
    <path d="M5.6 12a6.4 6.4 0 0 0 6.4 6.4" />
  </Line>
);

// monologue: a thought bubble, a puffy cloud (round bumps all the way round) trailing two small bubbles to the
// bottom left
export const MonologueIcon = () => (
  <Line>
    <path d="M10.8 4.39A3.82 3.82 0 0 1 17.38 4.74A3.18 3.18 0 0 1 21.11 8.75A2.92 2.92 0 0 1 19.19 13.4A3.7 3.7 0 0 1 13.05 15.19A3.6 3.6 0 0 1 7.33 12.77A2.85 2.85 0 0 1 6.33 7.97A3.32 3.32 0 0 1 10.8 4.39z" />
    <circle cx="6.2" cy="18" r="1.5" />
    <circle cx="2.9" cy="21.2" r="1" fill="currentColor" />
  </Line>
);

// back: an arrow pointing left, for the exit button at the end of the bar when it's the way back up (inside a moment
// or a monologue folder). drawn like the exit icon (FeedApp.jsx): stroke 2
export const BackIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </svg>
);

// the two music services' marks, for stereo's album page (its links) and /post's album editor (its link fields):
// simplified, in one colour (the text colour): a solid shape with the mark cut out of it, so the page shows through

// Spotify: a solid circle with its three sound waves cut out
export const SpotifyLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <mask id="fa-spotify-cut">
        <rect width="24" height="24" fill="#fff" />
        <g fill="none" stroke="#000" strokeLinecap="round">
          <path d="M5.6 9.3c4-1.2 8.8-.8 12.4 1.3" strokeWidth="2.1" />
          <path d="M6.4 12.6c3.2-.9 7-.6 9.9 1.1" strokeWidth="1.8" />
          <path d="M7.1 15.7c2.6-.7 5.4-.5 7.6.8" strokeWidth="1.5" />
        </g>
      </mask>
    </defs>
    <circle cx="12" cy="12" r="12" fill="currentColor" mask="url(#fa-spotify-cut)" />
  </svg>
);

// Apple Music: a solid rounded tile with its note cut out
export const AppleMusicLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <mask id="fa-apple-cut">
        <rect width="24" height="24" fill="#fff" />
        <path
          fill="#000"
          d="M16.6 5.3v9.6a2.4 2.4 0 1 1-1.5-2.23V8.6l-5.6 1.2v6.9a2.4 2.4 0 1 1-1.5-2.23V7.8a.8.8 0 0 1 .63-.78l7.1-1.5a.75.75 0 0 1 .87.78z"
        />
      </mask>
    </defs>
    <rect width="24" height="24" rx="5.5" fill="currentColor" mask="url(#fa-apple-cut)" />
  </svg>
);
