import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_COLOR_MODE,
  DEFAULT_THEME,
  THEMES,
  type ColorMode,
  type ThemeId,
} from "../design/themes";

export type PageWidth = "readable" | "full";

type AppearanceState = {
  theme: ThemeId;
  mode: ColorMode;
  pageWidth: PageWidth;
  sidebarOpen: boolean;
  setTheme: (theme: ThemeId) => void;
  setMode: (mode: ColorMode) => void;
  setPageWidth: (pageWidth: PageWidth) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
};

/** index.html reads this key too, to avoid a flash of the wrong theme. */
export const APPEARANCE_KEY = "wordflow.appearance";

export const useAppearance = create<AppearanceState>()(
  persist(
    (set) => ({
      theme: DEFAULT_THEME,
      mode: DEFAULT_COLOR_MODE,
      pageWidth: "readable",
      sidebarOpen: true,
      setTheme: (theme) => set({ theme }),
      setMode: (mode) => set({ mode }),
      setPageWidth: (pageWidth) => set({ pageWidth }),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
    }),
    { name: APPEARANCE_KEY },
  ),
);

const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");

function applyToDocument({ theme, mode }: AppearanceState) {
  const root = document.documentElement;
  // A theme that was removed from the app falls back to the default one.
  root.dataset.theme = THEMES.includes(theme) ? theme : DEFAULT_THEME;
  root.classList.toggle(
    "dark",
    mode === "dark" || (mode === "system" && prefersDark.matches),
  );
}

applyToDocument(useAppearance.getState());
useAppearance.subscribe(applyToDocument);
prefersDark.addEventListener("change", () =>
  applyToDocument(useAppearance.getState()),
);
