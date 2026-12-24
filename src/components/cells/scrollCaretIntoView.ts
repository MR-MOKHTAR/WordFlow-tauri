import type { EditorView } from "@tiptap/pm/view";

/** Space kept between the cursor and the edge of the window, in pixels. */
const MARGIN = 48;

/**
 * Scrolls just enough to keep the cursor in sight while writing. The default of
 * ProseMirror also moves every outer container, which makes the list of
 * sections jump.
 */
export function scrollCaretIntoView(view: EditorView): boolean {
  const scroller = view.dom.closest<HTMLElement>("[data-note-scroller]");
  if (!scroller) return true;

  const caret = view.coordsAtPos(view.state.selection.head);
  const frame = scroller.getBoundingClientRect();
  if (caret.bottom > frame.bottom - MARGIN) {
    scroller.scrollTop += caret.bottom - (frame.bottom - MARGIN);
  } else if (caret.top < frame.top + MARGIN) {
    scroller.scrollTop -= frame.top + MARGIN - caret.top;
  }
  return true;
}
