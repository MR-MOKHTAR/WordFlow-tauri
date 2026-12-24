import type { Editor } from "@tiptap/react";
import type { Mark, Node } from "@tiptap/pm/model";
import { toPoints } from "./document/marks";

export const MIN_SIZE = 4;
export const MAX_SIZE = 200;

/** Font and size of a piece of text; the size is in points, as in Word. */
export type FontLook = { font: string; size: number };

type Piece = { from: number; to: number; mark?: Mark; look: FontLook };

const roundToHalf = (size: number) => Math.round(size * 2) / 2;

const firstFamily = (stack: string) =>
  stack.split(",")[0].replace(/["']/g, "").trim();

/** How text without a font of its own looks in this paragraph or heading. */
function lookOfBlock({ view }: Editor, position: number): FontLook {
  const element = view.nodeDOM(position);
  const style = getComputedStyle(
    element instanceof HTMLElement ? element : view.dom,
  );
  return {
    font: firstFamily(style.fontFamily),
    size: roundToHalf(toPoints(style.fontSize) ?? 12),
  };
}

const styleMark = (marks: readonly Mark[]) =>
  marks.find(({ type }) => type.name === "textStyle");

const lookOf = (mark: Mark | undefined, block: FontLook): FontLook => ({
  font: mark?.attrs.fontFamily ?? block.font,
  size: toPoints(mark?.attrs.fontSize ?? null) ?? block.size,
});

/** Every selected piece of text that has one look. */
function* selectedPieces(editor: Editor): Generator<Piece> {
  const { doc, selection } = editor.state;
  for (const { $from, $to } of selection.ranges) {
    const blocks: { node: Node; start: number }[] = [];
    doc.nodesBetween($from.pos, $to.pos, (node, start) => {
      if (node.isTextblock) blocks.push({ node, start });
      return !node.isTextblock;
    });
    for (const { node: block, start } of blocks) {
      const blockLook = lookOfBlock(editor, start);
      let position = start + 1;
      for (const child of block.children) {
        const from = Math.max(position, $from.pos);
        const to = Math.min((position += child.nodeSize), $to.pos);
        if (!child.isText || from >= to) continue;
        const mark = styleMark(child.marks);
        yield { from, to, mark, look: lookOf(mark, blockLook) };
      }
    }
  }
}

/** The look that text typed at the cursor will have. */
function lookAtCursor(editor: Editor): Piece {
  const { selection, storedMarks } = editor.state;
  const { $from } = selection;
  const mark = styleMark(storedMarks ?? $from.marks());
  const block = lookOfBlock(editor, $from.depth ? $from.before() : 0);
  return { from: $from.pos, to: $from.pos, mark, look: lookOf(mark, block) };
}

/** Font and size of the selected text. Null stands for more than one. */
export function readLook(editor: Editor): {
  font: string | null;
  size: number | null;
} {
  let look: { font: string | null; size: number | null } | undefined;
  for (const piece of selectedPieces(editor)) {
    look ??= { ...piece.look };
    if (look.font !== piece.look.font) look.font = null;
    if (look.size !== piece.look.size) look.size = null;
    if (look.font === null && look.size === null) break;
  }
  return look ?? lookAtCursor(editor).look;
}

type LookAttributes = { fontFamily?: string | null; fontSize?: string | null };

/** Changes the selected text, or what is typed next if nothing is selected. */
function changeLook(
  editor: Editor,
  change: (look: FontLook) => LookAttributes,
) {
  const { state, view } = editor;
  const { tr } = state;
  const type = state.schema.marks.textStyle;
  const changed = ({ mark, look }: Piece) => {
    const attrs = { ...mark?.attrs, ...change(look) };
    return Object.values(attrs).some((value) => value != null)
      ? type.create(attrs)
      : null;
  };

  if (state.selection.empty) {
    const mark = changed(lookAtCursor(editor));
    if (mark) tr.addStoredMark(mark);
    else tr.removeStoredMark(type);
  }
  for (const piece of selectedPieces(editor)) {
    const mark = changed(piece);
    if (mark) tr.addMark(piece.from, piece.to, mark);
    else tr.removeMark(piece.from, piece.to, type);
  }
  view.dispatch(tr);
}

const css = (size: number) =>
  `${roundToHalf(Math.min(MAX_SIZE, Math.max(MIN_SIZE, size)))}pt`;

export const setFont = (editor: Editor, fontFamily: string) =>
  changeLook(editor, () => ({ fontFamily }));

export const setSize = (editor: Editor, size: number) =>
  changeLook(editor, () => ({ fontSize: css(size) }));

/** Makes every piece of the text larger or smaller by this many points. */
export const stepSize = (editor: Editor, step: number) =>
  changeLook(editor, ({ size }) => ({ fontSize: css(size + step) }));

/** Goes back to the font and size of the paragraph. */
export const clearFont = (editor: Editor) =>
  changeLook(editor, () => ({ fontFamily: null, fontSize: null }));
