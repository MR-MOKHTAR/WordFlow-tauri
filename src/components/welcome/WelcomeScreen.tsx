import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  LuFilePlus2,
  LuFolderOpen,
  LuSearch,
  LuSettings,
} from "react-icons/lu";
import { usePanels } from "../../stores/panels";
import useNewFile from "../contexts/newfile/useNewFile";
import { focusNoteSearch } from "../Hooks/useShortcuts";
import useOpenWord from "../word/useOpenWord";

/** Shown while no note is open. */
export default function WelcomeScreen() {
  const { t } = useTranslation();
  const { setOpenNewFileModal } = useNewFile();
  const openWord = useOpenWord();
  const setSettingsOpen = usePanels((s) => s.setSettingsOpen);

  return (
    <main className="flex min-w-0 flex-1 items-center justify-center bg-surface p-6">
      <div className="w-80">
        <h1 className="text-lg font-bold">{t("welcome.title")}</h1>
        <p className="mt-1 mb-4 text-sm leading-7 text-balance text-ink-muted">
          {t("welcome.hint")}
        </p>
        <Action
          icon={<LuFilePlus2 size={16} />}
          label={t("welcome.newNote")}
          shortcut="Ctrl+N"
          onClick={() => setOpenNewFileModal(true)}
        />
        <Action
          icon={<LuFolderOpen size={16} />}
          label={t("word.open")}
          shortcut="Ctrl+O"
          onClick={openWord}
        />
        <Action
          icon={<LuSearch size={16} />}
          label={t("welcome.search")}
          shortcut="Ctrl+Shift+F"
          onClick={focusNoteSearch}
        />
        <Action
          icon={<LuSettings size={16} />}
          label={t("welcome.settings")}
          shortcut="Ctrl+,"
          onClick={() => setSettingsOpen(true)}
        />
      </div>
    </main>
  );
}

function Action({
  icon,
  label,
  shortcut,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  shortcut: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex h-10 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 text-sm transition-colors duration-100 hover:bg-hover"
    >
      <span className="text-accent-text">{icon}</span>
      {label}
      <span className="ms-auto">
        <kbd dir="ltr" className="font-ui text-xs text-ink-muted">
          {shortcut}
        </kbd>
      </span>
    </button>
  );
}
