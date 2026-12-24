import { create } from "zustand";
import { BundleType, getBundleType, getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { saveAllNotes } from "../../stores/notes";
import {
  IGNORED_SNOOZE,
  LATER_SNOOZE,
  isCheckDue,
  loadPrefs,
  mayShowCard,
  savePrefs,
  type UpdatePrefs,
} from "./updatePolicy";

const RELEASES_URL = "https://github.com/MR-MOKHTAR/WordFlow-tauri/releases";
const CHECK_TIMEOUT = 20_000;

export type UpdatePhase =
  | "idle"
  | "checking"
  | "upToDate"
  | "checkFailed"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "failed";

/** The step that failed, which is also the step that "retry" runs again. */
export type UpdateFailure = "download" | "save" | "install";

type UpdateState = {
  phase: UpdatePhase;
  currentVersion: string;
  failure: UpdateFailure | null;
  /** The version on offer, once a check has found one. */
  version: string | null;
  notes: string;
  downloadedBytes: number;
  totalBytes: number | null;
  /** False for a build that has no installer, which can't replace itself. */
  canInstall: boolean;
  /** Linux packages are installed as administrator. */
  asksPassword: boolean;
  cardOpen: boolean;
  prefs: UpdatePrefs;

  init: () => Promise<void>;
  checkIfDue: () => Promise<void>;
  checkNow: () => Promise<void>;
  download: () => Promise<void>;
  /** `mayClose` can ask the user; the update waits if it resolves to false. */
  installAndRestart: (mayClose: () => Promise<boolean>) => Promise<void>;
  remindLater: () => void;
  skipVersion: () => void;
  hideCard: () => void;
  setAutoCheck: (on: boolean) => void;
};

export const isBusy = (phase: UpdatePhase) =>
  phase === "checking" || phase === "downloading" || phase === "installing";

export const releaseUrl = (version: string | null) =>
  version ? `${RELEASES_URL}/tag/v${version}` : `${RELEASES_URL}/latest`;

// The plugin's handle to the found update. It lives outside the store because
// it is a live native resource, not something a component renders.
let pending: Update | null = null;
// An AppImage is replaced as soon as it is downloaded; see `download`.
let installed = false;
let bundle: BundleType | null = null;

async function saveNotes() {
  if (!(await saveAllNotes())) throw new Error("A note could not be saved");
}

export const useUpdateStore = create<UpdateState>((set, get) => {
  const patchPrefs = (patch: Partial<UpdatePrefs>) => {
    const prefs = { ...get().prefs, ...patch };
    savePrefs(prefs);
    set({ prefs });
  };

  /** Returns true when a newer version is on offer. */
  const runCheck = async (): Promise<boolean> => {
    set({ phase: "checking" });
    try {
      const update = await check({ timeout: CHECK_TIMEOUT });
      patchPrefs({ lastCheckedAt: Date.now() });
      await pending?.close().catch(() => {});
      pending = update;
      installed = false;
      if (!update) {
        set({ phase: "upToDate", version: null, notes: "" });
        return false;
      }
      set({
        phase: "available",
        version: update.version,
        notes: update.body?.trim() ?? "",
      });
      return true;
    } catch (err) {
      console.error("Update check failed:", err);
      set({ phase: "checkFailed" });
      return false;
    }
  };

  /** A check may replace a found update, but never one that is in progress. */
  const canCheck = () => {
    const { phase } = get();
    return !isBusy(phase) && phase !== "ready" && phase !== "failed";
  };

  const fail = (failure: UpdateFailure, err: unknown) => {
    console.error(`Update failed (${failure}):`, err);
    set({ phase: "failed", failure, cardOpen: true });
  };

  return {
    phase: "idle",
    currentVersion: "",
    failure: null,
    version: null,
    notes: "",
    downloadedBytes: 0,
    totalBytes: null,
    canInstall: false,
    asksPassword: false,
    cardOpen: false,
    prefs: loadPrefs(),

    init: async () => {
      try {
        const currentVersion = await getVersion();
        bundle = (await getBundleType()) ?? null;
        set({
          currentVersion,
          canInstall: bundle !== null,
          asksPassword: bundle === BundleType.Deb || bundle === BundleType.Rpm,
        });
      } catch (err) {
        console.error("Could not read the app version:", err);
      }
    },

    checkIfDue: async () => {
      if (!canCheck() || !isCheckDue(get().prefs, Date.now())) return;
      const before = get().phase;
      const found = await runCheck();
      if (!found) {
        // Nobody asked for this check, so nobody needs to hear that it failed.
        if (get().phase === "checkFailed") set({ phase: before });
        return;
      }
      const now = Date.now();
      if (!mayShowCard(get().prefs, get().version!, now)) return;
      patchPrefs({ snoozedUntil: now + IGNORED_SNOOZE });
      set({ cardOpen: true });
    },

    checkNow: async () => {
      if (canCheck()) await runCheck();
    },

    download: async () => {
      if (!pending || isBusy(get().phase)) return;
      set({
        phase: "downloading",
        failure: null,
        downloadedBytes: 0,
        totalBytes: null,
        cardOpen: true,
      });
      try {
        let received = 0;
        await pending.download((event) => {
          if (event.event === "Started") {
            set({ totalBytes: event.data.contentLength ?? null });
          } else if (event.event === "Progress") {
            received += event.data.chunkLength;
            set({ downloadedBytes: received });
          }
        });
        if (bundle === BundleType.AppImage) {
          // Swapping the file needs no password and doesn't disturb the running
          // app, so the new version opens next time even without a restart now.
          await pending.install();
          installed = true;
        }
        set({ phase: "ready", cardOpen: true });
      } catch (err) {
        fail("download", err);
      }
    },

    installAndRestart: async (mayClose) => {
      const { phase, failure } = get();
      const retrying = phase === "failed" && failure !== "download";
      if (!pending || (phase !== "ready" && !retrying)) return;
      set({ phase: "installing", failure: null });

      let step: UpdateFailure = "save";
      try {
        // On Windows the installer ends the app, so nothing runs after it.
        await saveNotes();
        if (!(await mayClose())) {
          set({ phase: "ready" });
          return;
        }
        if (!installed) {
          step = "install";
          await pending.install();
          installed = true;
          // A password prompt can stay open for a while, and typing goes on.
          step = "save";
          await saveNotes();
        }
        step = "install";
        await relaunch();
      } catch (err) {
        fail(step, err);
      }
    },

    remindLater: () => {
      patchPrefs({ snoozedUntil: Date.now() + LATER_SNOOZE });
      set({ cardOpen: false });
    },

    skipVersion: () => {
      patchPrefs({ skippedVersion: get().version });
      set({ cardOpen: false });
    },

    hideCard: () => set({ cardOpen: false }),

    setAutoCheck: (on) => patchPrefs({ autoCheck: on }),
  };
});
