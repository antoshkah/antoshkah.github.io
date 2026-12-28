// the admin page's icons: line drawings on a 24 × 24 grid in the text colour (like the feed's, feed/icons.jsx). the two
// music services' marks are the feed's (feed/icons.jsx)
const Line = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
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

// a new album for stereo: a record (its label and its hole) with a small plus at its corner
export const NewAlbumIcon = () => (
  <Line>
    <path d="M20.5 12A8.5 8.5 0 1 1 12 3.5" />
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="0.6" fill="currentColor" />
    <path d="M19 2.5v5M16.5 5h5" />
  </Line>
);
