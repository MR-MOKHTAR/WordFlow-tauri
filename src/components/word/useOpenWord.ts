import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { loadWordLink, noteOfWordFile } from "../../services/db/wordLinks";
import { chooseWordFile } from "../../services/word/choosePath";
import { toHtml } from "../../services/word/content";
import {
  failureOf,
  fileModified,
  openWord,
} from "../../services/word/wordFiles";
import {
  createNote,
  deleteNote,
  replaceContent,
  showNote,
  useNotes,
} from "../../stores/notes";
import { askUser } from "../../stores/question";
import { notify } from "../../stores/toast";
import { setWordLink, showWordLink } from "../../stores/wordLink";

function freeName(name: string, taken: string[]): string {
  let free = name;
  for (let n = 2; taken.includes(free); n++) free = `${name} (${n})`;
  return free;
}

/** Reads a Word file into the note it belongs to, or into a new one. */
async function read(path: string, known: string | null): Promise<string> {
  const { content, name, key, ...file } = await openWord(path);
  const html = toHtml(content);
  if (known) {
    await replaceContent(known, html);
    await setWordLink(known, { key, ...file, pending: false });
    return known;
  }
  const taken = useNotes.getState().notes.map((note) => note.name);
  const note = freeName(name, taken);
  const created = await createNote(note, html);
  if (!created.success) throw new Error(created.error);
  try {
    await setWordLink(note, { key, ...file, pending: false });
  } catch (error) {
    await deleteNote(note);
    throw error;
  }
  return note;
}

/** Lets the user pick a Word file and opens it as a note. */
export default function useOpenWord() {
  const { t } = useTranslation();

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

  return useCallback(async () => {
    try {
      const path = await chooseWordFile({
        word: t("word.files"),
        all: t("word.allFiles"),
      });
      if (!path) return;
      const known = await noteOfWordFile(path);
      if (known && (await upToDateNote(known, path))) return await showNote(known);
      notify("info", t("word.opening"), 60_000);
      const note = await read(path, known);
      await showNote(note);
      await showWordLink(note);
      notify("success", t("word.opened", { name: note }), 2000);
    } catch (error) {
      console.error(error);
      notify("error", t(`word.failures.${failureOf(error)}`), 8000);
    }
  }, [t, upToDateNote]);
}
