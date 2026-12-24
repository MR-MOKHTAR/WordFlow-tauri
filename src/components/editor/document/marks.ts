import { Extension, Mark } from "@tiptap/core";
import { TextStyle } from "@tiptap/extension-text-style";
import { fontStack } from "../../../design/documentFonts";
import { source } from "./attributes";
import { inkInDarkMode, inkOn } from "./inkColors";

/** A CSS size in points, the unit of Word, or null for relative sizes. */
export function toPoints(size: string | null): number | null {
  const parts = /^([\d.]+)(pt|px)$/.exec(size ?? "");
  return parts && Number(parts[1]) * (parts[2] === "px" ? 0.75 : 1);
}

/** `rgb(1, 2, 3)`, which the browser makes of every colour, as `#010203`. */
function toHex(color: string): string | null {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
  if (!parts) return null;
  const hex = parts.slice(1).map((v) => Number(v).toString(16).padStart(2, "0"));
  return "#" + hex.join("");
}

/** Colour, font and size of text. */
export const TextLook = TextStyle.configure({
  mergeNestedSpanStyles: false,
}).extend({
  parseHTML: () => [
    {
      tag: "span",
      consuming: false,
      getAttrs: ({ style }) =>
        style.color || style.fontFamily || style.fontSize ? {} : false,
    },
  ],

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => toHex(element.style.color),
        renderHTML: ({ color }) => {
          if (!color) return {};
          const inDark = inkInDarkMode(color);
          return {
            style: `color: ${color}` + (inDark ? `; --in-dark: ${inDark}` : ""),
          };
        },
      },
      fontFamily: {
        default: null,
        parseHTML: (element) =>
          element.style.fontFamily.split(",")[0].replace(/["']/g, "").trim() ||
          null,
        renderHTML: ({ fontFamily }) =>
          fontFamily ? { style: `font-family: ${fontStack(fontFamily)}` } : {},
      },
      fontSize: {
        default: null,
        // Text pasted from web pages can have sizes that Word doesn't know.
        parseHTML: ({ style }) =>
          toPoints(style.fontSize) ? style.fontSize : null,
        renderHTML: ({ fontSize }) =>
          fontSize ? { style: `font-size: ${fontSize}` } : {},
      },
    };
  },
});

export const Highlight = Mark.create({
  name: "highlight",

  addAttributes() {
    return {
      color: {
        default: "#ffe45c",
        parseHTML: (element) =>
          element.getAttribute("data-color") ??
          toHex(element.style.backgroundColor),
        renderHTML: ({ color }) => ({
          "data-color": color,
          style: `background-color: ${color}; color: ${inkOn(color)}`,
        }),
      },
    };
  },

  parseHTML: () => [{ tag: "mark" }],
  renderHTML: ({ HTMLAttributes }) => ["mark", HTMLAttributes, 0],
});

export const Subscript = Mark.create({
  name: "subscript",
  excludes: "superscript",
  parseHTML: () => [{ tag: "sub" }],
  renderHTML: ({ HTMLAttributes }) => ["sub", HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return { "Mod-=": () => this.editor.commands.toggleMark(this.name) };
  },
});

export const Superscript = Mark.create({
  name: "superscript",
  excludes: "subscript",
  parseHTML: () => [{ tag: "sup" }],
  renderHTML: ({ HTMLAttributes }) => ["sup", HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return { "Mod-Shift-=": () => this.editor.commands.toggleMark(this.name) };
  },
});

/** The formatting that a piece of text has in the Word file. */
const WordRun = Mark.create({
  name: "wordRun",
  addAttributes: () => ({ source }),
  parseHTML: () => [{ tag: "span[data-run]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    { "data-run": "", ...HTMLAttributes },
    0,
  ],
});

/** Something around text that Word keeps, such as a tracked insertion. */
const WordWrap = Mark.create({
  name: "wordWrap",
  inclusive: false,
  addAttributes: () => ({ source }),
  parseHTML: () => [{ tag: "span[data-wrap]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    { "data-wrap": "", ...HTMLAttributes },
    0,
  ],
});

export const WordMarks = Extension.create({
  name: "wordMarks",
  addExtensions: () => [WordRun, WordWrap],
});
