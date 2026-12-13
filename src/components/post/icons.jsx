// the admin page's icons: line drawings on a 24 × 24 grid in the text colour (like the feed's, feed/icons.jsx), and
// the two music services' marks for the stereo link buttons
const Line = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

// save: a floppy disk (the shutter at the top, the label below)
export const SaveIcon = () => (
  <Line>
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h11l3.5 3.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5Z" />
    <path d="M8 4v4.5h7V4" />
    <rect x="7.5" y="13" width="9" height="7" rx="0.6" />
  </Line>
);

// delete / remove: a bin
export const TrashIcon = () => (
  <Line>
    <path d="M4 6.5h16" />
    <path d="M9.5 6.5V4.5h5v2" />
    <path d="M6.5 6.5l.9 12.6a1.6 1.6 0 0 0 1.6 1.4h6a1.6 1.6 0 0 0 1.6-1.4l.9-12.6" />
    <path d="M10.2 10.5v6M13.8 10.5v6" />
  </Line>
);

// a new genre: a plus
export const AddIcon = () => (
  <Line>
    <path d="M12 5v14M5 12h14" />
  </Line>
);

// move a genre one row up / down the list: a chevron
export const UpIcon = () => (
  <Line>
    <polyline points="5.5 14.5 12 8 18.5 14.5" />
  </Line>
);

export const DownIcon = () => (
  <Line>
    <polyline points="5.5 9.5 12 16 18.5 9.5" />
  </Line>
);

// a new moment: the moments icon (a circle in a sharp square) with a small plus at its corner
export const NewMomentIcon = () => (
  <Line>
    <path d="M14 3.5H3.5v17h17V10" strokeLinejoin="miter" />
    <circle cx="12" cy="12" r="4.2" />
    <path d="M19 2.5v5M16.5 5h5" />
  </Line>
);

// photos for the archive: the archive box with an arrow going in
export const AddPhotosIcon = () => (
  <Line>
    <rect x="2.5" y="9" width="19" height="4.5" rx="1.2" />
    <path d="M4.5 13.5v5.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5.5" />
    <path d="M12 2.5v9M8.8 8.3 12 11.5l3.2-3.2" />
  </Line>
);

// a new monologue folder: a folder, its tab at the top left, with a plus inside
export const NewFolderIcon = () => (
  <Line>
    <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2.2h8.7A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z" />
    <path d="M12 10.5v6M9 13.5h6" />
  </Line>
);

// a new monologue entry: a pen writing a line
export const NewEntryIcon = () => (
  <Line>
    <path d="M15.5 4.5l4 4L9 19H5v-4Z" />
    <path d="M13 7l4 4" />
    <path d="M13 20.5h7.5" />
  </Line>
);

// the two services' marks, simplified, in one colour (the text colour: black in light mode, white in dark): a solid
// shape with the mark cut out of it, so the page shows through

// Spotify: a solid circle with its three sound waves cut out
export const SpotifyLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <mask id="pa-spotify-cut">
        <rect width="24" height="24" fill="#fff" />
        <g fill="none" stroke="#000" strokeLinecap="round">
          <path d="M5.6 9.3c4-1.2 8.8-.8 12.4 1.3" strokeWidth="2.1" />
          <path d="M6.4 12.6c3.2-.9 7-.6 9.9 1.1" strokeWidth="1.8" />
          <path d="M7.1 15.7c2.6-.7 5.4-.5 7.6.8" strokeWidth="1.5" />
        </g>
      </mask>
    </defs>
    <circle cx="12" cy="12" r="12" fill="currentColor" mask="url(#pa-spotify-cut)" />
  </svg>
);

// Apple Music: a solid rounded tile with its note cut out
export const AppleMusicLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <mask id="pa-apple-cut">
        <rect width="24" height="24" fill="#fff" />
        <path
          fill="#000"
          d="M16.6 5.3v9.6a2.4 2.4 0 1 1-1.5-2.23V8.6l-5.6 1.2v6.9a2.4 2.4 0 1 1-1.5-2.23V7.8a.8.8 0 0 1 .63-.78l7.1-1.5a.75.75 0 0 1 .87.78z"
        />
      </mask>
    </defs>
    <rect width="24" height="24" rx="5.5" fill="currentColor" mask="url(#pa-apple-cut)" />
  </svg>
);
