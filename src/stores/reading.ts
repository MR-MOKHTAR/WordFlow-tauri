import { create } from "zustand";
import { useAppearance } from "./appearance";
import { useFindBar } from "./find";
import { useNotes } from "./notes";

export type Section = "notes" | "outline" | "references";

type ReadingState = {
  reading: boolean;
  section: Section;
  reference: string | null;
  cleanup: boolean;
  zoom: number;
};

export const useReading = create<ReadingState>(() => ({
  reading: false,
  section: "notes",
  reference: null,
  cleanup: false,
  zoom: 100,
}));

export function showSection(section: Section, reference: string | null = null) {
  useReading.setState({ section, reference });
  useAppearance.getState().setSidebarOpen(true);
}

export function toggleReading() {
  useFindBar.setState({ withReplace: false });
  useReading.setState(({ reading }) => ({ reading: !reading, cleanup: false }));
}

// Newly opened documents must never inherit a dialog or a read-only editor.
useNotes.subscribe((state, last) => {
  if (state.openId !== last.openId) {
    useReading.setState({
      reading: false,
      section: "notes",
      reference: null,
      cleanup: false,
    });
  }
});
