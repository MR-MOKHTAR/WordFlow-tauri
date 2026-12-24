import { useTranslation } from "react-i18next";
import { FaRegFilePdf } from "react-icons/fa";
import useFileName from "../../contexts/fileName/useFileName";
import ToolButton from "../../toolbar/ToolButton";
import useMakePdf from "../../word/useMakePdf";

export default function CreatePDF() {
  const { t } = useTranslation();
  const { fileName } = useFileName();
  const makePdf = useMakePdf();
  return (
    <ToolButton
      label={t("header.exportPdf")}
      shortcut="Ctrl+P"
      icon={<FaRegFilePdf size={15} />}
      onClick={() => fileName && makePdf(fileName)}
    />
  );
}
