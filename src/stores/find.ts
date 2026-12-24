import { create } from "zustand";
import { useActiveEditor } from "./activeEditor";

type FindBarState = {
  isOpen: boolean;
  /** Shows the field for the new text too. */
  withReplace: boolean;
  text: string;
  replacement: string;
  exact: boolean;
};

export const FIND_INPUT_ID = "find-in-note";

/** What the bar over the text looks for. It stays the same from note to note. */
export const useFindBar = create<FindBarState>(() => ({
  isOpen: false,
  withReplace: false,
  text: "",
  replacement: "",
  exact: false,
}));

/** The text that is selected in the note, if it is short enough to look for. */
function selectedText(): string {
  const { editor } = useActiveEditor.getState();
  if (!editor || editor.isDestroyed || !editor.isFocused) return "";
  const { from, to, $from, $to } = editor.state.selection;
  if (!$from.sameParent($to) || to - from > 100) return "";
  return editor.state.doc.textBetween(from, to);
}

export function focusFindInput() {
  const input = document.getElementById(FIND_INPUT_ID);
  if (input instanceof HTMLInputElement) input.select();
}

/** Opens the bar, or goes back to it, ready to type. */
export function openFindBar(withReplace: boolean) {
  useFindBar.setState((state) => ({
    isOpen: true,
    withReplace: withReplace || (state.isOpen && state.withReplace),
    text: selectedText() || state.text,
  }));
  requestAnimationFrame(focusFindInput);
}
