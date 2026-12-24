import { Node, type Editor } from "@tiptap/core";
import { convertFileSrc } from "@tauri-apps/api/core";
import { dataAttribute, source } from "./attributes";

/** Address under which the app serves a stored picture. */
const pictureUrl = (media: string) => convertFileSrc(media, "wordmedia");

const size = (name: "width" | "height") => ({
  default: null,
  parseHTML: (element: HTMLElement) =>
    Number(element.getAttribute(name)) || null,
});

/** A picture. `media` is its name in the app's storage, never a web address. */
export const Picture = Node.create({
  name: "image",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes: () => ({
    source,
    media: dataAttribute("data-media"),
    width: size("width"),
    height: size("height"),
    alt: { default: null },
  }),

  parseHTML: () => [{ tag: "img[data-media]" }],
  renderHTML: ({ node, HTMLAttributes }) => [
    "img",
    { ...HTMLAttributes, src: pictureUrl(node.attrs.media ?? "") },
  ],
});

/**
 * Parts of a Word file that the editor shows but can't change: footnote marks,
 * fields, equations, comments. They go back into the file as they were.
 */
export const WordInline = Node.create({
  name: "wordInline",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes: () => ({
    source,
    kind: dataAttribute("data-kind"),
    label: { default: "", parseHTML: (el) => el.textContent, rendered: false },
  }),

  parseHTML: () => [{ tag: "span[data-word-inline]", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => [
    "span",
    { "data-word-inline": "", ...HTMLAttributes },
    node.attrs.label ?? "",
  ],
  renderText: ({ node }) =>
    node.attrs.kind === "deleted" ? "" : (node.attrs.label ?? ""),
});

/** The same for whole paragraphs, such as a table of contents. */
export const WordBlock = Node.create({
  name: "wordBlock",
  group: "block",
  atom: true,

  addAttributes: () => ({
    source,
    kind: dataAttribute("data-kind"),
    label: { default: "", parseHTML: (el) => el.textContent, rendered: false },
  }),

  parseHTML: () => [{ tag: "div[data-word-block]" }],
  renderHTML: ({ node, HTMLAttributes }) => [
    "div",
    { "data-word-block": "", dir: "auto", ...HTMLAttributes },
    node.attrs.label ?? "",
  ],
  renderText: ({ node }) => node.attrs.label ?? "",
});

/** Continues the text on a new page. */
export function insertPageBreak(editor: Editor): boolean {
  return (
    editor.commands.insertContent({ type: "pageBreak" }) &&
    editor.commands.splitBlock()
  );
}

export const PageBreak = Node.create({
  name: "pageBreak",
  // Ahead of the line break, which would take Ctrl+Enter as well.
  priority: 1100,
  group: "inline",
  inline: true,
  atom: true,

  parseHTML: () => [{ tag: "span[data-page-break]", priority: 60 }],
  renderHTML: () => ["span", { "data-page-break": "" }],
  renderText: () => "\n",

  addKeyboardShortcuts() {
    return { "Mod-Enter": () => insertPageBreak(this.editor) };
  },
});
