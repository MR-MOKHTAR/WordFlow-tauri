import Header from "./components/header/Header";
import SideBar from "./components/sideBar/SideBar";
import Editor from "./components/cells/Editor";
import { useEffect } from "react";
import useFileName from "./components/contexts/fileName/useFileName";
import WelcomeScreen from "./components/welcome/WelcomeScreen";
import ShowModals from "./components/ui/ShowModals";
import MyToast from "./components/ui/MyToast";
import useSaveFile from "./components/SaveFile/useSaveFile";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useTranslation } from "react-i18next";
import useAutosave from "./components/Hooks/useAutosave";
import useShortcuts from "./components/Hooks/useShortcuts";
import useSyncHtmlDir from "./components/Hooks/useSyncHtmlDir";
import useToast from "./components/contexts/toast/useToast";
import useWordLinkSync from "./components/word/useWordLinkSync";
import useWriteBeforeClose from "./components/word/useWriteBeforeClose";

function App() {
  const { fileName } = useFileName();
  const saveFile = useSaveFile({ mode: "instant" });
  const { t } = useTranslation();
  const { setToast, setIsShowToast } = useToast();
  useSyncHtmlDir();
  useShortcuts();
  useAutosave();
  useWordLinkSync();
  const writeBeforeClose = useWriteBeforeClose();

  useEffect(() => {
    let isClosing = false;
    let hasWarned = false;
    const appWindow = getCurrentWindow();
    const unlisten = appWindow.onCloseRequested(async (event) => {
      if (isClosing) return; // Allow close to proceed

      if (fileName) {
        event.preventDefault(); // Pause closing to save
        isClosing = true;
        const saved = await saveFile(fileName);
        if (!saved && !hasWarned) {
          // Stay open once so the text can be copied; a second attempt closes.
          isClosing = false;
          hasWarned = true;
          setToast({
            type: "error",
            message: t("toast.closeUnsaved"),
            duration: 10000,
          });
          setIsShowToast(true);
          return;
        }
        if (!(await writeBeforeClose())) {
          isClosing = false;
          return;
        }
        await appWindow.close(); // Re-trigger close
      }
    });

    return () => {
      unlisten.then((f) => f());
    };
  }, [fileName, saveFile, writeBeforeClose, setToast, setIsShowToast, t]);

  return (
    <div className="flex h-screen flex-col">
      <Header />
      <div className="flex min-h-0 flex-1">
        <SideBar />
        {fileName ? <Editor /> : <WelcomeScreen />}
      </div>
      <ShowModals />
      <MyToast />
    </div>
  );
}

export default App;
