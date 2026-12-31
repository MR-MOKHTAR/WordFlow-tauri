import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  LuBookOpenText,
  LuChevronDown,
  LuFilePlus2,
  LuFileText,
  LuFolderOpen,
  LuListTree,
  LuMessageSquareText,
  LuPanelRight,
  LuPencil,
  LuReplace,
  LuSave,
  LuSearch,
  LuWandSparkles,
} from "react-icons/lu";
import { FaRegFilePdf, FaRegFileWord } from "react-icons/fa";
import { useAppearance } from "../../stores/appearance";
import { openFindBar } from "../../stores/find";
import { useOpenNoteName } from "../../stores/notes";
import { usePanels } from "../../stores/panels";
import { showSection, toggleReading, useReading } from "../../stores/reading";
import useMakePdf from "../word/useMakePdf";
import useOpenWord from "../word/useOpenWord";
import useSaveNote from "../word/useSaveNote";
import useWriteWord from "../word/useWriteWord";
import MenuRow from "../ui/MenuRow";
import Popover from "../ui/Popover";

type Action = {
  icon: ReactNode;
  label: string;
  shortcut?: string;
  run: () => void;
};

function Menu({ label, actions }: { label: string; actions: Action[] }) {
  return (
    <Popover
      label={label}
      className="min-w-60"
      trigger={
        <button
          type="button"
          className="flex h-8 items-center gap-1 rounded-control px-2 text-sm hover:bg-hover aria-expanded:bg-hover"
        >
          {label} <LuChevronDown size={12} className="text-ink-muted" />
        </button>
      }
    >
      {(close) =>
        actions.map((action) => (
          <MenuRow
            key={action.label}
            icon={action.icon}
            onClick={() => {
              close();
              action.run();
            }}
          >
            <span className="flex items-center justify-between gap-5">
              {action.label}
              <kbd dir="ltr" className="font-ui text-xs text-ink-muted">
                {action.shortcut}
              </kbd>
            </span>
          </MenuRow>
        ))
      }
    </Popover>
  );
}

export default function DocumentMenus() {
  const { t } = useTranslation();
  const note = useOpenNoteName();
  const reading = useReading((s) => s.reading);
  const { sidebarOpen, toggleSidebar } = useAppearance();
  const open = useOpenWord();
  const save = useSaveNote();
  const write = useWriteWord();
  const pdf = useMakePdf();
  const files: Action[] = [
    {
      icon: <LuFilePlus2 />,
      label: t("header.newNote"),
      shortcut: "Ctrl+N",
      run: () => usePanels.getState().setNewNoteOpen(true),
    },
    {
      icon: <LuFolderOpen />,
      label: t("word.open"),
      shortcut: "Ctrl+O",
      run: open,
    },
  ];
  const view: Action[] = [
    {
      icon: <LuPanelRight />,
      label: t(sidebarOpen ? "header.hideNotes" : "header.showNotes"),
      shortcut: "Ctrl+\\",
      run: toggleSidebar,
    },
  ];
  if (note) {
    files.push(
      { icon: <LuSave />, label: t("save.now"), shortcut: "Ctrl+S", run: save },
      {
        icon: <FaRegFileWord />,
        label: t("word.saveAs"),
        shortcut: "Ctrl+Shift+S",
        run: () => write(note, { choose: true }),
      },
      {
        icon: <FaRegFilePdf />,
        label: t("header.exportPdf"),
        shortcut: "Ctrl+P",
        run: () => pdf(note),
      },
    );
    view.push(
      {
        icon: <LuFileText />,
        label: t("sidebar.label"),
        run: () => showSection("notes"),
      },
      {
        icon: <LuListTree />,
        label: t("study.outline"),
        shortcut: "Ctrl+Shift+O",
        run: () => showSection("outline"),
      },
      {
        icon: <LuMessageSquareText />,
        label: t("study.references"),
        run: () => showSection("references"),
      },
      {
        icon: reading ? <LuPencil /> : <LuBookOpenText />,
        label: t(reading ? "study.edit" : "study.read"),
        shortcut: "F8",
        run: toggleReading,
      },
    );
  }
  return (
    <>
      <Menu label={t("study.file")} actions={files} />
      {note && !reading && (
        <Menu
          label={t("study.edit")}
          actions={[
            {
              icon: <LuSearch />,
              label: t("find.label"),
              shortcut: "Ctrl+F",
              run: () => openFindBar(false),
            },
            {
              icon: <LuReplace />,
              label: t("study.replace"),
              shortcut: "Ctrl+H",
              run: () => openFindBar(true),
            },
            {
              icon: <LuWandSparkles />,
              label: t("cleanup.title"),
              run: () => useReading.setState({ cleanup: true }),
            },
          ]}
        />
      )}
      <Menu label={t("study.view")} actions={view} />
    </>
  );
}
