import { Extension } from "@tiptap/core";
import Heading from "@tiptap/extension-heading";
import { dataAttribute, source } from "./attributes";

/** What paragraphs, headings and lists remember of a Word file. */
export const WordBlocks = Extension.create({
  name: "wordBlocks",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          source,
          dir: {
            default: null,
            parseHTML: (element) => element.getAttribute("dir"),
          },
          /** Indents of the Word file, as CSS. Only shown, never saved back. */
          look: dataAttribute("data-look", {
            renderHTML: ({ look }) =>
              look ? { "data-look": look, style: look } : {},
          }),
          /** Number that Word puts in front of a heading. */
          label: dataAttribute("data-label", { keepOnSplit: false }),
        },
      },
      {
        types: ["orderedList", "bulletList"],
        attributes: { source },
      },
      {
        types: ["orderedList"],
        attributes: {
          /** Word's name of the numbering, such as "arabicAbjad". */
          format: dataAttribute("data-format"),
        },
      },
    ];
  },
});

/** Word has nine heading levels and HTML six, so the last ones share a tag. */
export const DocumentHeading = Heading.extend({
  addAttributes() {
    return {
      level: {
        default: 1,
        parseHTML: (element) =>
          Number(element.getAttribute("data-level") ?? element.tagName.slice(1)),
        renderHTML: ({ level }) => (level > 6 ? { "data-level": level } : {}),
      },
    };
  },

  parseHTML() {
    return [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}` }));
  },

  renderHTML({ node, HTMLAttributes }) {
    return [`h${Math.min(node.attrs.level, 6)}`, HTMLAttributes, 0];
  },
});
