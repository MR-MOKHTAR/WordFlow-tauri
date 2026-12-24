/**
 * Colours offered for text and highlighting. They are saved inside the note as
 * hex values, so Word and PDF files show the same colour as the app.
 *
 * Each text colour keeps a contrast of at least 4.5:1 on white and 3:1 on the
 * dark surface, so a note stays readable in both modes. Highlights are light
 * tints and always carry dark text (see document.css).
 */
export type DocumentColor = { id: string; value: string };

export const TEXT_COLORS: DocumentColor[] = [
  { id: "red", value: "#d92d20" },
  { id: "orange", value: "#c2570c" },
  { id: "gold", value: "#9a6b00" },
  { id: "green", value: "#1e8745" },
  { id: "blue", value: "#2b6cd4" },
  { id: "purple", value: "#8b4bd6" },
  { id: "pink", value: "#c93a86" },
  { id: "gray", value: "#6f747c" },
];

export const HIGHLIGHT_COLORS: DocumentColor[] = [
  { id: "yellow", value: "#ffe45c" },
  { id: "orange", value: "#ffc78a" },
  { id: "red", value: "#ffb3ab" },
  { id: "pink", value: "#ffb8de" },
  { id: "purple", value: "#d9c2ff" },
  { id: "blue", value: "#b3d7ff" },
  { id: "green", value: "#b5ecb0" },
  { id: "gray", value: "#dcdee2" },
];
