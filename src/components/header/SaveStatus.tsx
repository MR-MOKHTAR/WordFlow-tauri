import { useTranslation } from "react-i18next";
import { LuCheck, LuSave } from "react-icons/lu";
import { useOpenNote } from "../../stores/notes";
import { useWordLink } from "../../stores/wordLink";
import Tooltip from "../ui/Tooltip";
import useSaveNote from "../word/useSaveNote";

/**
 * Shows whether the note is saved, also to its Word file if it has one. A click
 * saves it, like Ctrl+S.
 */
export default function SaveStatus() {
  const { t } = useTranslation();
  const isChanged = useOpenNote()?.isDirty;
  const save = useSaveNote();
  const link = useWordLink((s) => s.link);
  const isDirty = isChanged || link?.pending;
  const wordFile = link?.path?.split(/[\\/]/).pop();

  const status = isChanged
    ? "save.unsaved"
    : link?.pending && wordFile
      ? "save.pendingWord"
      : wordFile
        ? "save.savedWord"
        : "save.local";

  return (
    <Tooltip
      content={
        <>
          {wordFile ? t("save.toWord", { name: wordFile }) : t("save.now")}{" "}
          <bdi className="opacity-70">Ctrl+S</bdi>
        </>
      }
    >
      <button
        type="button"
        onClick={save}
        className="flex h-(--control-size) items-center gap-1.5 rounded-control px-2 text-xs whitespace-nowrap transition-colors duration-100 hover:bg-(--control-hover)"
      >
        {isDirty ? (
          <LuSave size={15} />
        ) : (
          <LuCheck size={15} className="text-success" />
        )}
        <span aria-live="polite">{t(status)}</span>
      </button>
    </Tooltip>
  );
}
