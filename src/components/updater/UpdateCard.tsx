import { useEffect, type ReactNode } from "react";
import { MdOutlineSystemUpdateAlt } from "react-icons/md";
import { useTranslation } from "react-i18next";
import { useUpdateStore } from "../../services/updater/updateStore";
import { usePanels } from "../../stores/panels";
import { formatNumber } from "../../Utils/numberUtils";
import UnifiedButton from "../ui/Buttons/UnifiedButton";
import DownloadProgress from "./DownloadProgress";
import useAppLanguage from "./useAppLanguage";
import useUpdateActions from "./useUpdateActions";

/** Long enough for the app to open and for the user to start writing. */
const FIRST_CHECK_DELAY = 10_000;
/** How often to ask whether a check is due; the policy decides the answer. */
const DUE_POLL_INTERVAL = 60 * 60 * 1000;

/**
 * Looks for updates in the background and offers one in a small corner card.
 * The card never takes focus or covers the page, so writing goes on under it.
 */
export default function UpdateCard() {
  const init = useUpdateStore((s) => s.init);
  const checkIfDue = useUpdateStore((s) => s.checkIfDue);
  const cardOpen = useUpdateStore((s) => s.cardOpen);
  // The settings panel shows the same thing, and the two would overlap.
  const settingsOpen = usePanels((s) => s.settingsOpen);

  useEffect(() => {
    init();
    // A development build would be offered every release.
    if (import.meta.env.DEV || import.meta.env.VITE_WORDFLOW_TEST_BUILD === "true") return;
    const first = setTimeout(checkIfDue, FIRST_CHECK_DELAY);
    const poll = setInterval(checkIfDue, DUE_POLL_INTERVAL);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [init, checkIfDue]);

  return cardOpen && !settingsOpen ? <CardContent /> : null;
}

function CardContent() {
  const { t } = useTranslation();
  const lang = useAppLanguage();
  const phase = useUpdateStore((s) => s.phase);
  const failure = useUpdateStore((s) => s.failure);
  const notes = useUpdateStore((s) => s.notes);
  const canInstall = useUpdateStore((s) => s.canInstall);
  const asksPassword = useUpdateStore((s) => s.asksPassword);
  const version = formatNumber(useUpdateStore((s) => s.version) ?? "", lang);
  const currentVersion = formatNumber(
    useUpdateStore((s) => s.currentVersion),
    lang,
  );
  const remindLater = useUpdateStore((s) => s.remindLater);
  const skipVersion = useUpdateStore((s) => s.skipVersion);
  const hideCard = useUpdateStore((s) => s.hideCard);
  const { download, restart, retry, openReleasePage } = useUpdateActions();

  if (phase === "available") {
    return (
      <Card
        title={t("update.available", { version })}
        subtitle={t("update.current", { version: currentVersion })}
        actions={
          <>
            <UnifiedButton
              variant="contained"
              size="small"
              onClick={
                canInstall
                  ? download
                  : () => {
                      openReleasePage();
                      remindLater();
                    }
              }
            >
              {t(canInstall ? "update.install" : "update.openPage")}
            </UnifiedButton>
            <UnifiedButton variant="text" size="small" onClick={remindLater}>
              {t("update.later")}
            </UnifiedButton>
            <button
              type="button"
              onClick={skipVersion}
              className="ms-auto cursor-pointer whitespace-nowrap text-xs text-ink-muted hover:text-ink"
            >
              {t("update.skip")}
            </button>
          </>
        }
      >
        {notes && (
          <p
            dir="auto"
            className="line-clamp-4 whitespace-pre-line text-sm text-ink-muted"
          >
            {notes}
          </p>
        )}
      </Card>
    );
  }

  if (phase === "downloading") {
    return (
      <Card
        title={t("update.downloading", { version })}
        subtitle={t("update.keepWriting")}
        actions={
          <UnifiedButton variant="text" size="small" onClick={hideCard}>
            {t("update.hide")}
          </UnifiedButton>
        }
      >
        <DownloadProgress />
      </Card>
    );
  }

  if (phase === "ready" || phase === "installing") {
    const installing = phase === "installing";
    return (
      <Card
        title={t("update.ready", { version })}
        subtitle={t(asksPassword ? "update.readyHintPassword" : "update.readyHint")}
        actions={
          <>
            <UnifiedButton
              variant="contained"
              size="small"
              onClick={restart}
              disabled={installing}
            >
              {t(installing ? "update.installing" : "update.restart")}
            </UnifiedButton>
            {!installing && (
              <UnifiedButton variant="text" size="small" onClick={hideCard}>
                {t("update.later")}
              </UnifiedButton>
            )}
          </>
        }
      />
    );
  }

  if (phase === "failed" && failure) {
    return (
      <Card
        title={t(`update.failed.${failure}`)}
        subtitle={t(`update.failedHint.${failure}`)}
        actions={
          <>
            <UnifiedButton variant="contained" size="small" onClick={retry}>
              {t("common.retry")}
            </UnifiedButton>
            <UnifiedButton variant="text" size="small" onClick={hideCard}>
              {t("update.later")}
            </UnifiedButton>
            {failure !== "save" && (
              <button
                type="button"
                onClick={openReleasePage}
                className="ms-auto cursor-pointer whitespace-nowrap text-xs text-ink-muted hover:text-ink"
              >
                {t("update.openPage")}
              </button>
            )}
          </>
        }
      />
    );
  }

  return null;
}

type CardProps = {
  title: string;
  subtitle: string;
  actions: ReactNode;
  children?: ReactNode;
};

function Card({ title, subtitle, actions, children }: CardProps) {
  return (
    <section
      role="status"
      aria-label={title}
      className="fixed bottom-4 end-4 z-40 flex w-80 max-w-[calc(100vw-2rem)] animate-pop-in flex-col gap-3 rounded-panel bg-pop p-4 text-ink shadow-panel"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-text">
          <MdOutlineSystemUpdateAlt size={20} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-ink-muted">{subtitle}</p>
        </div>
      </div>
      {children}
      <div className="flex items-center gap-1.5">{actions}</div>
    </section>
  );
}
