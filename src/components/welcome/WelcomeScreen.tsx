import { useTranslation } from "react-i18next";
import {
  LuFeather,
  LuFilePlus2,
  LuFolderOpen,
  LuSearch,
  LuSettings,
} from "react-icons/lu";
import { usePanels } from "../../stores/panels";
import { focusNoteSearch } from "../Hooks/useShortcuts";
import useOpenWord from "../word/useOpenWord";

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const openWord = useOpenWord();
  const { setNewNoteOpen, setSettingsOpen } = usePanels.getState();

  return (
    <main className="document-desk flex min-w-0 flex-1 items-center justify-center">
      <section className="w-full max-w-[500px] rounded-panel border border-line bg-surface px-8 py-7 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="rounded-panel bg-accent-soft p-3 text-accent-text">
            <LuFeather size={26} />
          </span>
          <div>
            <h1 className="text-xl font-bold">{t("welcome.title")}</h1>
            <p className="mt-1 text-sm leading-6 text-ink-muted">
              {t("welcome.hint")}
            </p>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={openWord}
            className="flex flex-col gap-2 rounded-lg bg-accent p-4 text-start text-on-accent hover:bg-accent-hover"
          >
            <LuFolderOpen size={23} />
            <span className="font-medium">{t("word.open")}</span>
            <kbd dir="ltr" className="font-ui text-xs opacity-90">
              Ctrl+O
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => setNewNoteOpen(true)}
            className="flex flex-col gap-2 rounded-lg border border-line-strong p-4 text-start hover:bg-chrome"
          >
            <LuFilePlus2 size={23} className="text-accent-text" />
            <span className="font-medium">{t("welcome.newNote")}</span>
            <kbd dir="ltr" className="font-ui text-xs text-ink-muted">
              Ctrl+N
            </kbd>
          </button>
        </div>
        <div className="mt-5 flex items-center justify-between text-sm text-ink-muted">
          <button
            type="button"
            className="flex items-center gap-2 hover:text-accent-text"
            onClick={focusNoteSearch}
          >
            <LuSearch size={16} /> {t("welcome.search")}
          </button>
          <button
            type="button"
            className="flex items-center gap-2 hover:text-accent-text"
            onClick={() => setSettingsOpen(true)}
          >
            <LuSettings size={16} /> {t("header.settings")}
          </button>
        </div>
      </section>
    </main>
  );
}
