import { create } from "zustand";

type PanelsState = {
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
};

export const usePanels = create<PanelsState>((set) => ({
  settingsOpen: false,
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
}));
