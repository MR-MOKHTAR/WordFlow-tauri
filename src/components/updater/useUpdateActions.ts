import { useCallback } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { releaseUrl, useUpdateStore } from "../../services/updater/updateStore";
import useSaveOpenWork from "./useSaveOpenWork";

/** What the update card and the settings section can both do. */
export default function useUpdateActions() {
  const save = useSaveOpenWork();
  const failure = useUpdateStore((s) => s.failure);
  const download = useUpdateStore((s) => s.download);
  const installAndRestart = useUpdateStore((s) => s.installAndRestart);

  const openReleasePage = useCallback(() => {
    openUrl(releaseUrl(useUpdateStore.getState().version)).catch((err) =>
      console.error("Could not open the release page:", err),
    );
  }, []);

  const restart = useCallback(
    () => installAndRestart(save),
    [installAndRestart, save],
  );

  return {
    download,
    restart,
    retry: failure === "download" ? download : restart,
    openReleasePage,
  };
}
