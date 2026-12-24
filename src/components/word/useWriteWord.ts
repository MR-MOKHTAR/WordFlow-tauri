import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { loadWordLink } from "../../services/db/wordLinks";
import { chooseTarget } from "../../services/word/choosePath";
import {
  failureOf,
  saveWord,
  type SaveRequest,
} from "../../services/word/wordFiles";
import { askUser } from "../../stores/question";
import { setWordLink } from "../../stores/wordLink";
import useNotify from "../contexts/toast/useNotify";
import useConfirmReplace from "./useConfirmReplace";
import useNoteDocument from "./useNoteDocument";

/**
 * Saves a note as a Word file: to the file it belongs to or, with `choose`, to
 * a new place. The note belongs to that file from then on, as in Word.
 * Resolves to false if the file was not written.
 */
export default function useWriteWord() {
  const { t } = useTranslation();
  const notify = useNotify();
  const confirmReplace = useConfirmReplace();
  const readNote = useNoteDocument();

  /** Writes, and asks the user about what stands in the way. */
  const write = useCallback(
    async (request: SaveRequest): Promise<number | null | undefined> => {
      try {
        return await saveWord(request);
      } catch (error) {
        const failure = failureOf(error);
        if (failure === "changedOnDisk") {
          const answer = await askUser({
            title: t("word.changedTitle"),
            message: t("word.changedMessage"),
            choices: [
              { value: "replace", label: t("word.replace"), main: true },
            ],
          });
          return answer ? write({ ...request, modified: null }) : undefined;
        }
        if (failure === "sourceMissing") {
          const answer = await askUser({
            title: t("word.sourceMissingTitle"),
            message: t("word.sourceMissingMessage"),
            choices: [{ value: "plain", label: t("word.savePlain"), main: true }],
          });
          return answer ? write({ ...request, key: null }) : undefined;
        }
        console.error(error);
        notify("error", t("word.saveFailed"), 6000);
        return undefined;
      }
    },
    [t, notify],
  );

  return useCallback(
    async (note: string, { choose = false } = {}): Promise<boolean> => {
      const link = await loadWordLink(note);
      const path =
        choose || !link?.path
          ? await chooseTarget(note, "docx", confirmReplace)
          : link.path;
      if (!path) return false;

      // Before the text is read: what is typed from now on is not in the file.
      if (link) await setWordLink(note, { ...link, pending: false });
      const document = await readNote(note);
      const modified =
        document &&
        (await write({
          path,
          key: link?.key ?? null,
          modified: path === link?.path ? link.modified : null,
          ...document,
        }));
      const typed = (await loadWordLink(note))?.pending ?? false;
      if (!document || modified === undefined) {
        const pending = typed || !!link?.pending;
        if (link) await setWordLink(note, { ...link, pending });
        return false;
      }

      const key = link?.key ?? null;
      await setWordLink(note, { key, path, modified, pending: typed });
      const name = path.split(/[\\/]/).pop();
      notify("success", t("word.saved", { name }), 2500);
      return true;
    },
    [t, notify, confirmReplace, readNote, write],
  );
}
