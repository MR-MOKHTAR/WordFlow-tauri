import { create } from "zustand";

type TextFontState = {
  fontFamily: string;
  fontSize: string;
  setFontFamily: (fontFamily: string) => void;
  setFontSize: (fontSize: string) => void;
};

/** The font of text that has no font of its own. */
export const useTextFont = create<TextFontState>((set) => ({
  fontFamily: localStorage.getItem("fontFamily") || "Vazir",
  fontSize: localStorage.getItem("fontSize") || "16",
  setFontFamily: (fontFamily) => {
    localStorage.setItem("fontFamily", fontFamily);
    set({ fontFamily });
  },
  setFontSize: (fontSize) => {
    localStorage.setItem("fontSize", fontSize);
    set({ fontSize });
  },
}));
