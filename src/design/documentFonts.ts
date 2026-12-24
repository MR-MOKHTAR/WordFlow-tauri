export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 48;

/** Fonts that ship with the app. The families are declared in fonts.css. */
export const FONTS = [
  // فارسی
  { label: "وزیر", value: "Vazir" },
  { label: "شبنم", value: "Shabnam" },
  { label: "صمیم", value: "Samim FD" },
  { label: "ایران‌سنس", value: "IRANSans" },
  { label: "امیری (فارسی)", value: "Amiri fa" },
  { label: "القلم قرآن", value: "Al Qalam" },
  { label: "نستعلیق", value: "IranNastaliq" },
  // عربی
  { label: "Amiri (عربی)", value: "Amiri" },
  { label: "Scheherazade", value: "Scheherazade New" },
  { label: "Noto Naskh Arabic", value: "Noto Naskh Arabic" },
  { label: "Noto Kufi Arabic", value: "Noto Kufi Arabic" },
];

/** Names that these fonts have in Word files, where they differ from ours. */
const OWN_NAMES: Record<string, string> = {
  Vazirmatn: "Vazir",
  Samim: "Samim FD",
};

/** The name under which the app knows a font of a Word file. */
export const ownFontName = (font: string) => OWN_NAMES[font] ?? font;

/** What the interface calls a font. */
export const fontLabel = (font: string) =>
  FONTS.find(({ value }) => value === ownFontName(font))?.label ?? font;

/** The font as CSS, with what to use when it isn't installed. */
export function fontStack(font: string): string {
  const names = [...new Set([font, ownFontName(font)])];
  return names
    .map((name) => `"${name.replace(/["\\;]/g, "")}"`)
    .concat("var(--doc-font)")
    .join(", ");
}
