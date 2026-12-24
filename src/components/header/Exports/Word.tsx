import { useTranslation } from "react-i18next";
import { FaRegFileWord } from "react-icons/fa";
import useFileName from "../../contexts/fileName/useFileName";
import ToolButton from "../../toolbar/ToolButton";
import useWriteWord from "../../word/useWriteWord";

/** Saves the note as a Word file in a place of the user's choice. */
export default function SaveAsWord() {
  const { t } = useTranslation();
  const { fileName } = useFileName();
  const writeWord = useWriteWord();
  return (
    <ToolButton
      label={t("word.saveAs")}
      shortcut="Ctrl+Shift+S"
      icon={<FaRegFileWord size={15} />}
      onClick={() => fileName && writeWord(fileName, { choose: true })}
    />
  );
}
