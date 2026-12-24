import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import History from "@tiptap/extension-history";
import Link from "@tiptap/extension-link";
import Strike from "@tiptap/extension-strike";
import TextAlign from "@tiptap/extension-text-align";
import { DocumentBehavior } from "./document/behavior";
import { DocumentHeading, WordBlocks } from "./document/blocks";
import {
  Highlight,
  Subscript,
  Superscript,
  TextLook,
  WordMarks,
} from "./document/marks";
import { PageBreak, Picture, WordBlock, WordInline } from "./document/objects";
import { tables } from "./document/tables";

/** Addresses that run code when they are opened. */
const UNSAFE_LINK = /^\s*(javascript|data|vbscript):/i;

/**
 * Everything a note can contain. The editor uses it, and so does the
 * conversion between the HTML in the database and Word files: something that
 * is missing here gets lost when a note is opened.
 */
export const editorExtensions: Extensions = [
  StarterKit.configure({
    undoRedo: false,
    heading: false,
    orderedList: {
      HTMLAttributes: { class: "order-list" },
      keepAttributes: true,
      keepMarks: true,
    },
    bulletList: {
      HTMLAttributes: { class: "bullet-list" },
      keepAttributes: true,
      keepMarks: true,
    },
    link: false,
    strike: false,
    // An empty line after the text only where the cursor needs one.
    trailingNode: {
      notAfter: ["paragraph", "heading", "bulletList", "orderedList"],
    },
    code: false,
    codeBlock: false,
    blockquote: false,
    dropcursor: false,
    gapcursor: false,
  }),
  History.configure({ depth: 100, newGroupDelay: 500 }),
  TextAlign.configure({ types: ["heading", "paragraph", "listItem"] }),
  DocumentHeading,
  WordBlocks,
  // Without its shortcut, Ctrl+Shift+S, which saves as a Word file.
  Strike.extend({ addKeyboardShortcuts: () => ({}) }),
  // Text that is typed after a link is not part of it.
  Link.extend({ inclusive: false }).configure({
    openOnClick: false,
    // Word files also link to bookmarks and to other files.
    isAllowedUri: (uri) => !!uri && !UNSAFE_LINK.test(uri),
    HTMLAttributes: { target: null, rel: null },
  }),
  TextLook,
  Highlight,
  Subscript,
  Superscript,
  WordMarks,
  Picture,
  WordInline,
  WordBlock,
  PageBreak,
  ...tables,
  DocumentBehavior,
];
