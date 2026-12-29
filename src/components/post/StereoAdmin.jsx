// stereo on the admin page: the feed's grid of album covers (feed/Stereo.jsx), where tapping a cover opens that album
// in its editor (AlbumEditor.jsx), and the corner button starts a new one. over the covers, the song of the day and
// the set (TodayAdmin.jsx); under them, the albums people recommended (Recommendations.jsx).
import { useState } from "react";
import { createPortal } from "react-dom";
import Stereo from "../feed/Stereo.jsx";
import { storefront } from "./apple-search.js";
import AlbumEditor from "./AlbumEditor.jsx";
import CornerButton from "./CornerButton.jsx";
import Recommendations from "./Recommendations.jsx";
import TodayAdmin from "./TodayAdmin.jsx";
import { NewAlbumIcon } from "./icons.jsx";

export default function StereoAdmin({ conn, reload, albums, days, set, theme }) {
  const [editing, setEditing] = useState(null); // { album }, null for a new one

  return (
    <>
      <Stereo
        albums={albums}
        onAlbum={(album) => setEditing({ album })}
        header={<TodayAdmin conn={conn} reload={reload} days={days} set={set} />}
        footer={<Recommendations conn={conn} />}
      />

      <CornerButton label="new album" theme={theme} onClick={() => setEditing({ album: null })}>
        <NewAlbumIcon />
      </CornerButton>

      {/* the editor covers the whole page, so it's drawn outside the section (whose fade-in would keep it under the
          nav), like a monologue entry's */}
      {editing &&
        createPortal(
          <AlbumEditor
            conn={conn}
            album={editing.album}
            country={storefront(albums.map((a) => a.apple))}
            onClose={() => setEditing(null)}
            onSaved={async () => {
              await reload();
              setEditing(null);
            }}
          />,
          document.body
        )}
    </>
  );
}
