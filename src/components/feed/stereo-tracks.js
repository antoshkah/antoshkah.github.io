// stereo: the genres on the wheel and their tracks.
//
// PLACEHOLDERS: the music source isn't chosen yet. a track with an empty `src` plays a short synth loop made in the
// browser (see Stereo.jsx), so the player and its visualiser can be judged now. once a source is picked, fill in
// `src` (an audio file's address, e.g. a 30 second preview) and `cover`; nothing else needs to change for
// audio files. (YouTube or SoundCloud would need their own player in Stereo.jsx instead.)
//
// each genre's `synth` sets the placeholder loop: tempo (bpm), root note (Hz) and the shape of the sound.
export const GENRES = [
  {
    name: "house",
    color: "#ff8a3d",
    synth: { bpm: 124, root: 110, wave: "sawtooth", steps: [0, 0, 7, 0, 10, 0, 7, 12] },
    tracks: [
      { title: "placeholder one", artist: "artist", cover: "", src: "" },
      { title: "placeholder two", artist: "artist", cover: "", src: "" },
      { title: "placeholder three", artist: "artist", cover: "", src: "" },
    ],
  },
  {
    name: "hip-hop",
    color: "#c9a7ff",
    synth: { bpm: 88, root: 73.4, wave: "square", steps: [0, 3, 0, 7, 5, 3, 0, -2] },
    tracks: [
      { title: "placeholder one", artist: "artist", cover: "", src: "" },
      { title: "placeholder two", artist: "artist", cover: "", src: "" },
    ],
  },
  {
    name: "jazz",
    color: "#ffd36b",
    synth: { bpm: 112, root: 130.8, wave: "triangle", steps: [0, 4, 7, 11, 14, 11, 7, 4] },
    tracks: [
      { title: "placeholder one", artist: "artist", cover: "", src: "" },
      { title: "placeholder two", artist: "artist", cover: "", src: "" },
    ],
  },
  {
    name: "electronic",
    color: "#5ce1e6",
    synth: { bpm: 132, root: 98, wave: "sawtooth", steps: [0, 12, 0, 12, 7, 19, 5, 17] },
    tracks: [
      { title: "placeholder one", artist: "artist", cover: "", src: "" },
      { title: "placeholder two", artist: "artist", cover: "", src: "" },
    ],
  },
  {
    name: "lo-fi",
    color: "#9fd18b",
    synth: { bpm: 76, root: 87.3, wave: "sine", steps: [0, 3, 7, 10, 7, 3, 0, -5] },
    tracks: [
      { title: "placeholder one", artist: "artist", cover: "", src: "" },
      { title: "placeholder two", artist: "artist", cover: "", src: "" },
    ],
  },
];
