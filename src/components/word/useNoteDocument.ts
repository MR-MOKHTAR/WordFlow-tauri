import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { JSONContent } from "@tiptap/core";
import { loadContent } from "../../services/db/notesRepo";
import { toDocument } from "../../services/word/content";
import type { NoteLook } from "../../services/word/wordFiles";
import { findNote, saveNote } from "../../stores/notes";
import { useTextFont } from "../../stores/textFont";

/** Saves a note and returns it as one document, or null if that failed. */
export default function useNoteDocument() {
  const { i18n } = useTranslation();
  const { fontFamily, fontSize } = useTextFont();

  return useCallback(
    async (
      note: string,
    ): Promise<{ content: JSONContent; look: NoteLook } | null> => {
      if (!(await saveNote(note))) return null;
      const id = findNote(note)?.id;
      const saved = id !== undefined && (await loadContent(id));
      if (!saved || !saved.success) return null;
      return {
        content: toDocument(saved.content),
        look: {
          // The setting calls this font by the name of its file.
          font: fontFamily === "Samim FD" ? "Samim" : fontFamily,
          size: Number(fontSize) || 16,
          language: i18n.language.split("-")[0],
        },
      };
    },
    [fontFamily, fontSize, i18n.language],
  );
}
