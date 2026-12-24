import { create } from "zustand";
import type { Editor } from "@tiptap/react";

type ActiveEditorState = {
  /** The editor that the toolbar in the top bar works on. */
  editor: Editor | null;
  setEditor: (editor: Editor) => void;
  /** Used when an editor mounts: takes the toolbar only if nothing else has it. */
  offerEditor: (editor: Editor) => void;
  releaseEditor: (editor: Editor) => void;
};

export const useActiveEditor = create<ActiveEditorState>((set) => ({
  editor: null,
  setEditor: (editor) => set({ editor }),
  offerEditor: (editor) =>
    set((s) => (s.editor && !s.editor.isDestroyed ? s : { editor })),
  releaseEditor: (editor) =>
    set((s) => (s.editor === editor ? { editor: null } : s)),
}));
