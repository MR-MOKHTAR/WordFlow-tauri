import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";
import NoteEditor from "./components/editor/NoteEditor";
import Header from "./components/header/Header";
import useShortcuts from "./components/Hooks/useShortcuts";
import useSyncHtmlDir from "./components/Hooks/useSyncHtmlDir";
import SideBar from "./components/sideBar/SideBar";
import MyToast from "./components/ui/MyToast";
import ShowModals from "./components/ui/ShowModals";
import UpdateCard from "./components/updater/UpdateCard";
import WelcomeScreen from "./components/welcome/WelcomeScreen";
import useWordLinkSync from "./components/word/useWordLinkSync";
import useWriteBeforeClose from "./components/word/useWriteBeforeClose";
import { saveAllNotes, useOpenNoteName } from "./stores/notes";
import { notify } from "./stores/toast";

function App() {
  const noteName = useOpenNoteName();
  const { t } = useTranslation();
  useSyncHtmlDir();
  useShortcuts();
  useWordLinkSync();
  const writeBeforeClose = useWriteBeforeClose();

  useEffect(() => {
    let isClosing = false;
    let hasWarned = false;
    const appWindow = getCurrentWindow();
    const unlisten = appWindow.onCloseRequested(async (event) => {
      if (isClosing) return; // Allow close to proceed

      event.preventDefault(); // Pause closing to save
      isClosing = true;
      if (!(await saveAllNotes()) && !hasWarned) {
        // Stay open once so the text can be copied; a second attempt closes.
        isClosing = false;
        hasWarned = true;
        notify("error", t("toast.closeUnsaved"), 10000);
        return;
      }
      if (!(await writeBeforeClose())) {
        isClosing = false;
        return;
      }
      await appWindow.close(); // Re-trigger close
    });

    return () => {
      unlisten.then((f) => f());
    };
  }, [writeBeforeClose, t]);

  return (
    <div className="flex h-screen flex-col">
      <Header />
      <div className="flex min-h-0 flex-1">
        <SideBar />
        {noteName ? <NoteEditor /> : <WelcomeScreen />}
      </div>
      <ShowModals />
      <MyToast />
      <UpdateCard />
    </div>
  );
}

export default App;
