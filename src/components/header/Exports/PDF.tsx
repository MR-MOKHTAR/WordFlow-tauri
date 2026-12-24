import { useTranslation } from "react-i18next";
import { FaRegFilePdf } from "react-icons/fa";
import { useOpenNoteName } from "../../../stores/notes";
import ToolButton from "../../toolbar/ToolButton";
import useMakePdf from "../../word/useMakePdf";

export default function CreatePDF() {
  const { t } = useTranslation();
  const noteName = useOpenNoteName();
  const makePdf = useMakePdf();
  return (
    <ToolButton
      label={t("header.exportPdf")}
      shortcut="Ctrl+P"
      icon={<FaRegFilePdf size={15} />}
      onClick={() => noteName && makePdf(noteName)}
    />
  );
}
