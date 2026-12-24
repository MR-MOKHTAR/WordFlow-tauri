import { useTranslation } from "react-i18next";
import {
  LuChevronDown,
  LuMinus,
  LuMonitor,
  LuMoon,
  LuPlus,
  LuSettings,
  LuSun,
} from "react-icons/lu";
import clsx from "clsx";
import { COLOR_MODES, THEMES, type ColorMode } from "../../design/themes";
import { useAppearance, type PageWidth } from "../../stores/appearance";
import { usePanels } from "../../stores/panels";
import { useTextFont } from "../../stores/textFont";
import { SUPPORTED_LANGUAGES } from "../i18next/i18n";
import UpdateSettings from "../updater/UpdateSettings";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";
import Popover from "../ui/Popover";
import { FONTS, MAX_FONT_SIZE, MIN_FONT_SIZE } from "../../design/documentFonts";
import Segmented from "./Segmented";
import SettingsSection from "./SettingsSection";

const modeIcons: Record<ColorMode, React.ReactNode> = {
  light: <LuSun size={15} />,
  dark: <LuMoon size={15} />,
  system: <LuMonitor size={15} />,
};

const PAGE_WIDTHS: PageWidth[] = ["readable", "full"];

/** Every setting of the app in one small panel. Changes apply at once. */
export default function SettingsPanel() {
  const { t, i18n } = useTranslation();
  const { settingsOpen, setSettingsOpen } = usePanels();
  const { theme, setTheme, mode, setMode, pageWidth, setPageWidth } =
    useAppearance();
  const { fontFamily, setFontFamily, fontSize, setFontSize } = useTextFont();
  const size = Number(fontSize);
  const language = (i18n.language || "fa").split("-")[0];

  return (
    <Popover
      label={t("header.settings")}
      open={settingsOpen}
      onOpenChange={setSettingsOpen}
      placement="bottom-end"
      className="w-[300px] p-4!"
      trigger={
        <ButtonWithIcon
          btnSize="sm"
          label={t("header.settings")}
          icon={<LuSettings size={16} />}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <SettingsSection title={t("settings.theme")}>
          <div className="flex gap-2" role="radiogroup">
            {THEMES.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={theme === id}
                onClick={() => setTheme(id)}
                className={clsx(
                  "flex flex-1 flex-col items-center gap-1.5 rounded-control py-2 text-xs transition-colors duration-100",
                  theme === id
                    ? "bg-accent-soft font-medium text-accent-text"
                    : "text-ink-muted hover:bg-hover",
                )}
              >
                {/* data-theme gives the swatch the colours of its own theme */}
                <span data-theme={id} className="size-6 rounded-full bg-accent" />
                {t(`settings.themes.${id}`)}
              </button>
            ))}
          </div>
          <Segmented
            label={t("settings.mode")}
            value={mode}
            onChange={setMode}
            options={COLOR_MODES.map((value) => ({
              value,
              label: t(`settings.modes.${value}`),
              icon: modeIcons[value],
            }))}
          />
        </SettingsSection>

        <SettingsSection title={t("settings.font")}>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <select
                value={fontFamily}
                aria-label={t("settings.font")}
                onChange={(e) => setFontFamily(e.target.value)}
                className="h-8 w-full appearance-none rounded-control border border-line-strong bg-surface ps-2 pe-7 text-sm text-ink"
              >
                {FONTS.map((font) => (
                  <option key={font.value} value={font.value}>
                    {font.label}
                  </option>
                ))}
              </select>
              <LuChevronDown
                size={14}
                className="pointer-events-none absolute inset-y-0 end-2 my-auto text-ink-muted"
              />
            </div>
            <div className="flex h-8 items-center rounded-control border border-line-strong">
              <ButtonWithIcon
                btnSize="sm"
                label={t("settings.smaller")}
                disabled={size <= MIN_FONT_SIZE}
                icon={<LuMinus size={14} />}
                onClick={() => setFontSize(String(size - 1))}
              />
              <span className="w-7 text-center text-sm">
                {size.toLocaleString(i18n.language)}
              </span>
              <ButtonWithIcon
                btnSize="sm"
                label={t("settings.larger")}
                disabled={size >= MAX_FONT_SIZE}
                icon={<LuPlus size={14} />}
                onClick={() => setFontSize(String(size + 1))}
              />
            </div>
          </div>
        </SettingsSection>

        <SettingsSection title={t("settings.pageWidth")}>
          <Segmented
            label={t("settings.pageWidth")}
            value={pageWidth}
            onChange={setPageWidth}
            options={PAGE_WIDTHS.map((value) => ({
              value,
              label: t(`settings.pageWidths.${value}`),
            }))}
          />
        </SettingsSection>

        <SettingsSection title={t("settings.language")}>
          <Segmented
            label={t("settings.language")}
            value={language}
            onChange={(lng) => i18n.changeLanguage(lng)}
            options={SUPPORTED_LANGUAGES.map((value) => ({
              value: value as string,
              label: t(`language.${value}`),
            }))}
          />
        </SettingsSection>

        <SettingsSection title={t("update.title")}>
          <UpdateSettings />
        </SettingsSection>
      </div>
    </Popover>
  );
}
