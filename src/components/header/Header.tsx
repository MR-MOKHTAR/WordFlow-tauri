import { useTranslation } from "react-i18next";
import { LuFilePlus2, LuPanelRight, LuSearch } from "react-icons/lu";
import { useAppearance } from "../../stores/appearance";
import { useOpenNoteName } from "../../stores/notes";
import { openFindBar } from "../../stores/find";
import { usePanels } from "../../stores/panels";
import SettingsPanel from "../settings/SettingsPanel";
import FormatToolbar, { Divider } from "../toolbar/FormatToolbar";
import ToolButton from "../toolbar/ToolButton";
import CreatePDF from "./Exports/PDF";
import SaveAsWord from "./Exports/Word";
import OpenWord from "./OpenWord";
import SaveStatus from "./SaveStatus";
import WindowControls from "./WindowControls";
import WordCount from "./WordCount";

/**
 * The only bar of the app: window buttons, formatting and file actions share
 * one row, so everything below it belongs to the text.
 */
export default function Header() {
  const { t } = useTranslation();
  const noteName = useOpenNoteName();
  const setNewNoteOpen = usePanels((s) => s.setNewNoteOpen);
  const sidebarOpen = useAppearance((s) => s.sidebarOpen);
  const toggleSidebar = useAppearance((s) => s.toggleSidebar);

  return (
    <header
      data-tauri-drag-region
      className="on-bar z-20 flex h-(--bar-height) shrink-0 items-center gap-0.5 border-b border-bar-edge bg-bar px-1.5 text-bar-ink select-none"
    >
      <WindowControls />
      <Divider />
      <ToolButton
        label={t(sidebarOpen ? "header.hideNotes" : "header.showNotes")}
        shortcut="Ctrl+\"
        icon={<LuPanelRight size={16} className="ltr:-scale-x-100" />}
        onClick={toggleSidebar}
      />
      <ToolButton
        label={t("header.newNote")}
        shortcut="Ctrl+N"
        icon={<LuFilePlus2 size={16} />}
        onClick={() => setNewNoteOpen(true)}
      />
      <OpenWord />

      {noteName && (
        <>
          <Divider />
          <FormatToolbar />
        </>
      )}

      <div
        data-tauri-drag-region
        className="h-full min-w-0 flex-1 truncate px-3 text-center max-lg:px-1 text-[13px] leading-(--bar-height) font-medium"
      >
        {noteName}
      </div>

      {noteName && (
        <>
          <ToolButton
            label={t("find.label")}
            shortcut="Ctrl+F"
            icon={<LuSearch size={15} />}
            onClick={() => openFindBar(false)}
          />
          <WordCount />
          <SaveStatus />
          <SaveAsWord />
          <CreatePDF />
        </>
      )}
      <SettingsPanel />
    </header>
  );
}
