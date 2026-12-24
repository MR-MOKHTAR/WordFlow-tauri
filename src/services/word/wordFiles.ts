import { invoke } from "@tauri-apps/api/core";
import type { JSONContent } from "@tiptap/core";

/** What can go wrong, as reported by src-tauri/src/commands.rs. */
export type WordFailure =
  | "notWord"
  | "protected"
  | "needsLibreOffice"
  | "changedOnDisk"
  | "sourceMissing"
  | "io"
  | "pdf";

export function failureOf(error: unknown): WordFailure {
  const code = (error as { code?: WordFailure } | null)?.code;
  return code ?? "io";
}

/** Settings of the editor that a new document takes over. */
export type NoteLook = { font: string; size: number; language: string };

export type OpenedWord = {
  /** Names the app's untouched copy of the file. */
  key: string;
  name: string;
  /** Null if the file was converted, so that it has no Word file yet. */
  path: string | null;
  modified: number | null;
  content: JSONContent;
};

export const openWord = (path: string) =>
  invoke<OpenedWord>("open_word", { path });

/** What a Word file gives to text without a font of its own. Size in points. */
export type BaseFont = { font: string | null; size: number };

/** The fonts of body text and of the heading levels 1 to 6 in an opened file. */
export const wordFonts = (key: string) =>
  invoke<(BaseFont | null)[]>("word_fonts", { key });

export type SaveRequest = {
  path: string;
  key: string | null;
  content: JSONContent;
  look: NoteLook;
  /** Refuses to write if the file changed after this moment. */
  modified: number | null;
};

/** Writes the Word file and returns when it was written. */
export const saveWord = (request: SaveRequest) =>
  invoke<number | null>("save_word", { request });

export const exportPdf = (request: {
  path: string;
  key: string | null;
  content: JSONContent;
  look: NoteLook;
  title: string;
}) => invoke<void>("export_pdf", { request });

export const fileModified = (path: string) =>
  invoke<number | null>("file_modified", { path });

export const wordSources = () => invoke<string[]>("word_sources");

export const forgetWordSource = (key: string) =>
  invoke<void>("forget_word_source", { key });
