import { useTranslation } from "react-i18next";
import { useUpdateStore } from "../../services/updater/updateStore";
import { formatNumber } from "../../Utils/numberUtils";
import Progress from "../ui/Progress";
import useAppLanguage from "./useAppLanguage";

const toMegabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);

export default function DownloadProgress() {
  const { t } = useTranslation();
  const lang = useAppLanguage();
  const downloaded = useUpdateStore((s) => s.downloadedBytes);
  const total = useUpdateStore((s) => s.totalBytes);

  if (!total) return <Progress />;

  const percent = Math.min(100, (downloaded / total) * 100);
  return (
    <div className="space-y-1.5">
      <div
        role="progressbar"
        aria-label={t("update.downloadingShort")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-1 overflow-hidden rounded-full bg-accent-soft"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-200"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-xs text-ink-muted tabular-nums">
        {t("update.progress", {
          done: formatNumber(toMegabytes(downloaded), lang),
          total: formatNumber(toMegabytes(total), lang),
        })}
      </p>
    </div>
  );
}
