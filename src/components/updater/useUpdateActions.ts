import { useCallback } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { releaseUrl, useUpdateStore } from "../../services/updater/updateStore";
import useWriteBeforeClose from "../word/useWriteBeforeClose";

/** What the update card and the settings section can both do. */
export default function useUpdateActions() {
  const mayClose = useWriteBeforeClose();
  const failure = useUpdateStore((s) => s.failure);
  const download = useUpdateStore((s) => s.download);
  const installAndRestart = useUpdateStore((s) => s.installAndRestart);

  const openReleasePage = useCallback(() => {
    openUrl(releaseUrl(useUpdateStore.getState().version)).catch((err) =>
      console.error("Could not open the release page:", err),
    );
  }, []);

  const restart = useCallback(
    () => installAndRestart(mayClose),
    [installAndRestart, mayClose],
  );

  return {
    download,
    restart,
    retry: failure === "download" ? download : restart,
    openReleasePage,
  };
}
