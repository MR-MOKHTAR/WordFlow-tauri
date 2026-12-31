import { useTranslation } from "react-i18next";
import {
  LuBookOpenText,
  LuFeather,
  LuFilePlus2,
  LuPanelRight,
  LuPencil,
  LuSearch,
  LuWandSparkles,
} from "react-icons/lu";
import { useAppearance } from "../../stores/appearance";
import { useOpenNoteName } from "../../stores/notes";
import { openFindBar } from "../../stores/find";
import { usePanels } from "../../stores/panels";
import { toggleReading, useReading } from "../../stores/reading";
import SettingsPanel from "../settings/SettingsPanel";
import FormatToolbar, { Divider } from "../toolbar/FormatToolbar";
import ToolButton from "../toolbar/ToolButton";
import DocumentMenus from "./DocumentMenus";
import CreatePDF from "./Exports/PDF";
import SaveAsWord from "./Exports/Word";
import OpenWord from "./OpenWord";
import WindowControls from "./WindowControls";

export default function Header() {
  const { t } = useTranslation();
  const noteName = useOpenNoteName();
  const reading = useReading((s) => s.reading);
  const { sidebarOpen, toggleSidebar } = useAppearance();

  return (
    <header className="z-20 shrink-0 border-b border-line bg-surface select-none">
      <div data-tauri-drag-region className="flex h-12 items-center gap-1 px-2">
        <span className="mx-1 grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-on-accent">
          <LuFeather size={19} />
        </span>
        <span dir="ltr" className="me-2 text-base font-bold tracking-tight">
          WordFlow
        </span>
        <ToolButton
          label={t(sidebarOpen ? "header.hideNotes" : "header.showNotes")}
          shortcut="Ctrl+\"
          icon={<LuPanelRight size={17} className="ltr:-scale-x-100" />}
          active={sidebarOpen}
          onClick={toggleSidebar}
        />
        <DocumentMenus />
        <div
          data-tauri-drag-region
          className="h-full min-w-0 flex-1 truncate px-3 text-center text-sm leading-12 font-medium"
        >
          <bdi className="pointer-events-none">{noteName}</bdi>
        </div>
        {noteName && (
          <>
            <ToolButton
              label={t("find.label")}
              shortcut="Ctrl+F"
              icon={<LuSearch size={16} />}
              onClick={() => openFindBar(false)}
            />
            <button
              type="button"
              onClick={toggleReading}
              title="F8"
              aria-pressed={reading}
              className="mx-1 flex h-8 items-center gap-2 rounded-control bg-accent-soft px-3 text-sm font-medium text-accent-text hover:bg-hover"
            >
              {reading ? <LuPencil size={16} /> : <LuBookOpenText size={16} />}
              {t(reading ? "study.edit" : "study.read")}
            </button>
          </>
        )}
        <SettingsPanel />
        <Divider />
        <WindowControls />
      </div>
      {noteName && !reading && (
        <div className="flex h-11 items-center gap-1 border-t border-line bg-chrome px-3 max-lg:gap-0 max-lg:px-2">
          <ToolButton
            label={t("header.newNote")}
            shortcut="Ctrl+N"
            icon={<LuFilePlus2 size={16} />}
            onClick={() => usePanels.getState().setNewNoteOpen(true)}
          />
          <OpenWord />
          <Divider />
          <FormatToolbar />
          <Divider />
          <button
            type="button"
            onClick={() => useReading.setState({ cleanup: true })}
            title={t("cleanup.title")}
            className="flex h-7 shrink-0 items-center gap-1.5 rounded-control px-2 text-sm text-ink-muted hover:bg-hover"
          >
            <LuWandSparkles size={16} />
            <span className="max-lg:sr-only">{t("cleanup.title")}</span>
          </button>
          <div className="flex-1" />
          <SaveAsWord />
          <CreatePDF />
        </div>
      )}
    </header>
  );
}
