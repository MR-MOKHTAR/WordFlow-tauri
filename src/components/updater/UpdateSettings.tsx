import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { isBusy, useUpdateStore } from "../../services/updater/updateStore";
import { formatNumber } from "../../Utils/numberUtils";
import UnifiedButton from "../ui/Buttons/UnifiedButton";
import DownloadProgress from "./DownloadProgress";
import useAppLanguage from "./useAppLanguage";
import useUpdateActions from "./useUpdateActions";

/** The updates block of the settings panel. */
export default function UpdateSettings() {
  const { t } = useTranslation();
  const lang = useAppLanguage();
  const phase = useUpdateStore((s) => s.phase);
  const failure = useUpdateStore((s) => s.failure);
  const canInstall = useUpdateStore((s) => s.canInstall);
  const autoCheck = useUpdateStore((s) => s.prefs.autoCheck);
  const setAutoCheck = useUpdateStore((s) => s.setAutoCheck);
  const checkNow = useUpdateStore((s) => s.checkNow);
  const version = formatNumber(useUpdateStore((s) => s.version) ?? "", lang);
  const currentVersion = formatNumber(
    useUpdateStore((s) => s.currentVersion),
    lang,
  );
  const { download, restart, retry, openReleasePage } = useUpdateActions();

  const status = {
    idle: "",
    checking: t("update.checking"),
    upToDate: t("update.upToDate"),
    checkFailed: t("update.checkFailed"),
    available: t("update.available", { version }),
    downloading: t("update.downloading", { version }),
    ready: t("update.ready", { version }),
    installing: t("update.installing"),
    failed: failure ? t(`update.failed.${failure}`) : "",
  }[phase];

  const action =
    phase === "available"
      ? {
          label: t(canInstall ? "update.install" : "update.openPage"),
          run: canInstall ? download : openReleasePage,
        }
      : phase === "ready" || phase === "installing"
        ? { label: t("update.restart"), run: restart }
        : phase === "failed"
          ? { label: t("common.retry"), run: retry }
          : { label: t("update.check"), run: checkNow };

  const isError = phase === "checkFailed" || phase === "failed";

  return (
    <div className="flex flex-col items-start gap-3">
      <div>
        <p className="text-sm text-ink">
          {t("update.current", { version: currentVersion })}
        </p>
        <p
          role="status"
          className={clsx("text-xs", isError ? "text-danger" : "text-ink-muted")}
        >
          {status}
        </p>
      </div>

      {phase === "downloading" ? (
        <div className="w-full">
          <DownloadProgress />
        </div>
      ) : (
        <UnifiedButton
          variant={phase === "available" || phase === "ready" ? "contained" : "outlined"}
          size="small"
          onClick={action.run}
          disabled={isBusy(phase)}
        >
          {action.label}
        </UnifiedButton>
      )}

      <label className="flex cursor-pointer items-start gap-2">
        <input
          type="checkbox"
          checked={autoCheck}
          onChange={(e) => setAutoCheck(e.target.checked)}
          className="mt-1 size-4 shrink-0 accent-accent"
        />
        <span>
          <span className="block text-sm text-ink">{t("update.auto")}</span>
          <span className="block text-xs text-ink-muted">
            {t("update.autoHint")}
          </span>
        </span>
      </label>
    </div>
  );
}
