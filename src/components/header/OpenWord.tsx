import { useTranslation } from "react-i18next";
import { LuFolderOpen } from "react-icons/lu";
import ToolButton from "../toolbar/ToolButton";
import useOpenWord from "../word/useOpenWord";

export default function OpenWord() {
  const { t } = useTranslation();
  const openWord = useOpenWord();
  return (
    <ToolButton
      label={t("word.open")}
      shortcut="Ctrl+O"
      icon={<LuFolderOpen size={16} />}
      onClick={openWord}
    />
  );
}
