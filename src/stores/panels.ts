import { create } from "zustand";

type PanelsState = {
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  /** The window that asks for the name of a new note. */
  newNoteOpen: boolean;
  setNewNoteOpen: (open: boolean) => void;
  /** The name of the note that the user is asked about before it is deleted. */
  noteToDelete: string | null;
  setNoteToDelete: (name: string | null) => void;
};

export const usePanels = create<PanelsState>((set) => ({
  settingsOpen: false,
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  newNoteOpen: false,
  setNewNoteOpen: (newNoteOpen) => set({ newNoteOpen }),
  noteToDelete: null,
  setNoteToDelete: (noteToDelete) => set({ noteToDelete }),
}));
