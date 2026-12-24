import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { LuCheck, LuSave } from "react-icons/lu";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useFileName from "../contexts/fileName/useFileName";
import useSaveFile from "../SaveFile/useSaveFile";
import Tooltip from "../ui/Tooltip";

/** Shows whether the note is saved. A click saves it, like Ctrl+S. */
export default function SaveStatus() {
  const { t } = useTranslation();
  const { fileName } = useFileName();
  const { files } = useFilesContext();
  const saveFile = useSaveFile({ mode: "instant" });
  const isDirty = !!fileName && !!files[fileName]?.isDirty;

  const save = useCallback(() => {
    if (fileName) saveFile(fileName);
  }, [fileName, saveFile]);

  return (
    <Tooltip
      content={
        <>
          {t("save.now")} <bdi className="opacity-70">Ctrl+S</bdi>
        </>
      }
    >
      <button
        type="button"
        onClick={save}
        className="flex h-(--control-size) items-center gap-1.5 rounded-control px-2 text-xs whitespace-nowrap transition-colors duration-100 hover:bg-(--control-hover)"
      >
        {isDirty ? <LuSave size={15} /> : <LuCheck size={15} />}
        <span className="max-md:sr-only" aria-live="polite">
          {t(isDirty ? "save.unsaved" : "save.saved")}
        </span>
      </button>
    </Tooltip>
  );
}
