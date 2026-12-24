import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { LuCircleAlert, LuCircleCheck } from "react-icons/lu";
import { usePdfExport } from "../../stores/pdfExport";
import useNotify from "../contexts/toast/useNotify";
import UnifiedButton from "../ui/Buttons/UnifiedButton";
import MyModal from "../ui/MyModal";
import Progress from "../ui/Progress";
import useMakePdf from "./useMakePdf";

const close = () => usePdfExport.setState({ status: "idle" });

/** Reports on the PDF that is being made, and opens it when it is there. */
export default function PdfModal() {
  const { t } = useTranslation();
  const notify = useNotify();
  const { status, note, path } = usePdfExport();
  const makePdf = useMakePdf();

  const run = useCallback(
    async (action: Promise<void>) => {
      close();
      await action.catch((error) => {
        console.error(error);
        notify("error", t("pdf.openError"));
      });
    },
    [notify, t],
  );

  if (status === "idle") return null;
  if (status === "working") {
    return (
      <MyModal contentSize="sm" hasXbtn={false}>
        <p className="mb-4 text-center text-sm">{t("pdf.generating")}</p>
        <Progress />
      </MyModal>
    );
  }

  const done = status === "done";
  return (
    <MyModal contentSize="sm" hasXbtn={false} onClose={close}>
      <div className="flex items-start gap-2.5">
        {done ? (
          <LuCircleCheck size={20} className="mt-0.5 shrink-0 text-success" />
        ) : (
          <LuCircleAlert size={20} className="mt-0.5 shrink-0 text-danger" />
        )}
        <div className="min-w-0">
          <p className="text-sm">{t(done ? "pdf.success" : "pdf.error")}</p>
          <p dir="ltr" className="mt-1 text-xs break-all text-ink-muted">
            {path}
          </p>
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <UnifiedButton onClick={close} color="info">
          {t("common.close")}
        </UnifiedButton>
        {done ? (
          <>
            <UnifiedButton
              color="info"
              variant="outlined"
              onClick={() => run(revealItemInDir(path))}
            >
              {t("pdf.showInFolder")}
            </UnifiedButton>
            <UnifiedButton
              autoFocus
              variant="contained"
              onClick={() => run(openPath(path))}
            >
              {t("pdf.open")}
            </UnifiedButton>
          </>
        ) : (
          <UnifiedButton
            autoFocus
            variant="contained"
            onClick={() => makePdf(note, path)}
          >
            {t("common.retry")}
          </UnifiedButton>
        )}
      </div>
    </MyModal>
  );
}
