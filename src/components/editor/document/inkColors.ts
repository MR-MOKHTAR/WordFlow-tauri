/** Ink of text on a light background; the same as --ink in light mode. */
const DARK_INK = "#1f2023";

function channels(hex: string): number[] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  return [0, 2, 4].map((at) => parseInt(match[1].slice(at, at + 2), 16));
}

/** Brightness from 0 (black) to 1 (white), as the eye sees it. */
function brightness([r, g, b]: number[]): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Readable text colour on a filled background, in light and dark mode. */
export function inkOn(background: string): string {
  const rgb = channels(background);
  return rgb && brightness(rgb) < 0.5 ? "#ffffff" : DARK_INK;
}

/**
 * Word files often name black or navy as the text colour, which can't be read
 * on the dark surface. Returns a lighter tone of the same colour for dark mode,
 * or null if the colour is bright enough as it is.
 */
export function inkInDarkMode(color: string): string | null {
  const rgb = channels(color);
  if (!rgb) return null;
  const light = brightness(rgb);
  const wanted = 0.62;
  if (light >= 0.45) return null;
  const share = (wanted - light) / (1 - light);
  const lighter = rgb.map((value) => Math.round(value + (255 - value) * share));
  return "#" + lighter.map((v) => v.toString(16).padStart(2, "0")).join("");
}
