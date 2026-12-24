import { create } from "zustand";
import type { Editor } from "@tiptap/react";

type ActiveEditorState = {
  /** The editor on the screen. The toolbar in the top bar works on it. */
  editor: Editor | null;
  /** The `version` of the note that this editor shows. */
  version: string | null;
};

export const useActiveEditor = create<ActiveEditorState>(() => ({
  editor: null,
  version: null,
}));

/** The text on the screen, if this version of a note is the one shown there. */
export function readLiveText(version: string): string | null {
  const active = useActiveEditor.getState();
  if (active.version !== version || !active.editor) return null;
  return active.editor.isDestroyed ? null : active.editor.getHTML();
}
