import { useTranslation } from "react-i18next";
import { LuMinus, LuPlus, LuScanLine } from "react-icons/lu";
import { useAppearance } from "../../stores/appearance";
import { useReading } from "../../stores/reading";
import SaveStatus from "../header/SaveStatus";
import WordCount from "../header/WordCount";
import ToolButton from "../toolbar/ToolButton";

export default function StatusBar() {
  const { t } = useTranslation();
  const zoom = useReading((s) => s.zoom);
  const { pageWidth, setPageWidth } = useAppearance();
  const full = pageWidth === "full";

  return (
    <footer className="flex h-9 shrink-0 items-center gap-1 border-t border-line bg-surface px-3 text-xs text-ink-muted select-none">
      <SaveStatus />
      <span className="h-3 w-px bg-line-strong" />
      <WordCount />
      <div className="flex-1" />
      <ToolButton
        label={t("settings.pageWidth")}
        active={full}
        icon={<LuScanLine size={16} />}
        onClick={() => setPageWidth(full ? "readable" : "full")}
      />
      <div dir="ltr" className="flex items-center">
        <ToolButton
          label={t("study.smaller")}
          icon={<LuMinus size={15} />}
          disabled={zoom <= 70}
          onClick={() => useReading.setState({ zoom: zoom - 10 })}
        />
        <button
          type="button"
          className="w-12 rounded-control py-1 hover:bg-hover"
          title={t("study.reset")}
          onClick={() => useReading.setState({ zoom: 100 })}
        >
          {zoom}%
        </button>
        <ToolButton
          label={t("study.larger")}
          icon={<LuPlus size={15} />}
          disabled={zoom >= 180}
          onClick={() => useReading.setState({ zoom: zoom + 10 })}
        />
      </div>
    </footer>
  );
}
