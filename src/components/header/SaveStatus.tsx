import { useTranslation } from "react-i18next";
import { LuCheck, LuSave } from "react-icons/lu";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useFileName from "../contexts/fileName/useFileName";
import { useWordLink } from "../../stores/wordLink";
import Tooltip from "../ui/Tooltip";
import useSaveNote from "../word/useSaveNote";

/**
 * Shows whether the note is saved, also to its Word file if it has one. A click
 * saves it, like Ctrl+S.
 */
export default function SaveStatus() {
  const { t } = useTranslation();
  const { fileName } = useFileName();
  const { files } = useFilesContext();
  const save = useSaveNote();
  const link = useWordLink((s) => s.link);
  const isDirty =
    !!fileName && (!!files[fileName]?.isDirty || !!link?.pending);
  const wordFile = link?.path?.split(/[\\/]/).pop();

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
        {isDirty ? <LuSave size={15} /> : <LuCheck size={15} />}
        <span className="max-lg:sr-only" aria-live="polite">
          {t(isDirty ? "save.unsaved" : "save.saved")}
        </span>
      </button>
    </Tooltip>
  );
}
