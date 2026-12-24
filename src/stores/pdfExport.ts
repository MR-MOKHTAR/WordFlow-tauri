import { create } from "zustand";

type PdfExportState = {
  status: "idle" | "working" | "done" | "failed";
  /** The note that is being exported, and the file it goes to. */
  note: string;
  path: string;
};

/** The state of the window that reports on a PDF. */
export const usePdfExport = create<PdfExportState>(() => ({
  status: "idle",
  note: "",
  path: "",
}));
