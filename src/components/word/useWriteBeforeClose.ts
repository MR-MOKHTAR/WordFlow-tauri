import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { notesToWrite } from "../../services/db/wordLinks";
import { askUser } from "../../stores/question";
import { changedNoteIds } from "../../stores/wordLink";
import useWriteWord from "./useWriteWord";

/**
 * Asks about notes whose Word file is out of date. Resolves to false if the app
 * should stay open. The notes themselves are saved in any case.
 */
export default function useWriteBeforeClose() {
  const { t } = useTranslation();
  const writeWord = useWriteWord();

  return useCallback(async (): Promise<boolean> => {
    const notes = await notesToWrite(changedNoteIds());
    if (!notes.length) return true;
    const answer = await askUser({
      title: t("word.closeTitle"),
      message: t("word.closeMessage", { names: notes.join("، ") }),
      choices: [
        { value: "skip", label: t("word.closeSkip") },
        { value: "write", label: t("word.closeWrite"), main: true },
      ],
    });
    if (answer !== "write") return answer === "skip";
    for (const note of notes) {
      if (!(await writeWord(note))) return false;
    }
    return true;
  }, [t, writeWord]);
}
