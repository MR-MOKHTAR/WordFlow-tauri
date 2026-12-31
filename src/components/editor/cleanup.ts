import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";

export type Options = {
  letters: boolean;
  spacing: boolean;
  halfSpace: boolean;
};
export type Correction = { from: number; before: string; after: string };

// Deliberately keep tabs, line breaks, leading indentation and non-breaking spaces.
export function cleanPersian(text: string, options: Options) {
  if (!/[\u0600-\u06ff]/u.test(text)) return text;
  if (options.letters) text = text.replaceAll("ي", "ی").replaceAll("ك", "ک");
  if (options.spacing) {
    text = text
      .replace(/(\S) +([،؛؟!])/gu, "$1$2")
      .replace(/([،؛؟!])(?=[\u0621-\u063a\u0641-\u064aپچژگکی])/gu, "$1 ")
      .replace(/(\S) {2,}(?=\S)/gu, "$1 ");
  }
  if (options.halfSpace) {
    text = text.replace(
      /(^|[\s(«،؛])((?:ن)?م[یي]) +(?=[\u0621-\u063a\u0641-\u064aپچژگکی])/gu,
      "$1$2\u200c",
    );
  }
  return text;
}

export function corrections(
  state: EditorState,
  options: Options,
): Correction[] {
  const { doc, selection } = state;
  const from = selection.empty ? 0 : selection.from;
  const to = selection.empty ? doc.content.size : selection.to;
  const changes: Correction[] = [];
  doc.nodesBetween(from, to, (node: Node, pos) => {
    if (!node.isText || node.marks.some((m) => m.type.name === "link")) return;
    const start = Math.max(pos, from);
    const before = node.text!.slice(start - pos, to - pos);
    const after = cleanPersian(before, options);
    if (after !== before) changes.push({ from: start, before, after });
  });
  return changes;
}

// Replace text runs only. Retain Word source marks and never cross an inline object.
export function applyCorrections(state: EditorState, changes: Correction[]) {
  const tr = closeHistory(state.tr);
  for (const { from, before, after } of [...changes].reverse()) {
    const marks = state.doc.resolve(from).nodeAfter?.marks;
    tr.replaceWith(from, from + before.length, state.schema.text(after, marks));
  }
  return tr;
}
