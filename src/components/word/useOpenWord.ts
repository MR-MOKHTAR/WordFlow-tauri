import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  createNote,
  deleteNote,
  listNotes,
  saveCells,
} from "../../services/db/notesRepo";
import { loadWordLink, noteOfWordFile } from "../../services/db/wordLinks";
import { chooseWordFile } from "../../services/word/choosePath";
import { toHtml } from "../../services/word/content";
import {
  failureOf,
  fileModified,
  openWord,
} from "../../services/word/wordFiles";
import { askUser } from "../../stores/question";
import { setWordLink, showWordLink } from "../../stores/wordLink";
import useFileName from "../contexts/fileName/useFileName";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useNotify from "../contexts/toast/useNotify";
import useSaveFile from "../SaveFile/useSaveFile";

function freeName(name: string, taken: string[]): string {
  let free = name;
  for (let n = 2; taken.includes(free); n++) free = `${name} (${n})`;
  return free;
}

/** Lets the user pick a Word file and opens it as a note. */
export default function useOpenWord() {
  const { t } = useTranslation();
  const notify = useNotify();
  const { fileName, setFileName } = useFileName();
  const { files, openFileWithFetch, closeFile, updateCells } =
    useFilesContext();
  const saveFile = useSaveFile({ mode: "instant" });

  const show = useCallback(
    async (note: string) => {
      if (fileName && fileName !== note && files[fileName]?.isDirty) {
        void closeFile(fileName, saveFile);
      }
      if (await openFileWithFetch(note)) setFileName(note);
      else notify("error", t("toast.loadFailed", { name: note }));
    },
    [
      fileName,
      files,
      closeFile,
      saveFile,
      openFileWithFetch,
      setFileName,
      notify,
      t,
    ],
  );

  /** The note of this file, unless the file has a newer version to read. */
  const upToDateNote = useCallback(
    async (note: string, path: string): Promise<boolean> => {
      const link = await loadWordLink(note);
      const modified = await fileModified(path);
      if (!link || modified === null || modified === link.modified) return true;
      if (!link.pending) return false;
      const answer = await askUser({
        title: t("word.bothChangedTitle"),
        message: t("word.bothChangedMessage"),
        choices: [
          { value: "file", label: t("word.takeFile") },
          { value: "note", label: t("word.takeNote"), main: true },
        ],
      });
      return answer !== "file";
    },
    [t],
  );

  const read = useCallback(
    async (path: string, known: string | null) => {
      const { content, name, key, ...file } = await openWord(path);
      const cells = [
        { id: crypto.randomUUID(), title: "", content: toHtml(content), isOpen: true },
      ];
      const note = known ?? freeName(name, await listNotes());

      if (known) {
        // Stops a change that is still waiting to be saved over the new text.
        await saveFile(known);
      } else {
        const created = await createNote(note);
        if (!created.success) throw new Error(created.error);
      }
      try {
        const saved = await saveCells(note, cells);
        if (!saved.success) throw new Error(saved.error);
        await setWordLink(note, { key, ...file, pending: false });
      } catch (error) {
        if (!known) await deleteNote(note);
        throw error;
      }
      updateCells(note, cells);
      return note;
    },
    [saveFile, updateCells],
  );

  return useCallback(async () => {
    try {
      const path = await chooseWordFile({
        word: t("word.files"),
        all: t("word.allFiles"),
      });
      if (!path) return;
      const known = await noteOfWordFile(path);
      if (known && (await upToDateNote(known, path))) return await show(known);
      notify("info", t("word.opening"), 60_000);
      const note = await read(path, known);
      await show(note);
      await showWordLink(note);
      notify("success", t("word.opened", { name: note }), 2000);
    } catch (error) {
      console.error(error);
      notify("error", t(`word.failures.${failureOf(error)}`), 8000);
    }
  }, [t, notify, upToDateNote, read, show]);
}
