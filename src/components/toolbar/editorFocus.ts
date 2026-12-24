import type { Editor } from "@tiptap/react";

/**
 * Starts a command chain with the cursor back in the text at once. The focus
 * command of TipTap waits for the next frame, and keys typed until then would
 * go to the menu that is closing.
 */
export function focusedChain(editor: Editor) {
  editor.view.focus();
  return editor.chain().focus();
}

/** The text area of the editor, or null while it isn't on the page. */
export function editorElement(editor: Editor | null): HTMLElement | null {
  return editor && !editor.isDestroyed ? editor.view.dom : null;
}
