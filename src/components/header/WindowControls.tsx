import { getCurrentWindow } from "@tauri-apps/api/window";
import { useTranslation } from "react-i18next";
import { LuMinus, LuSquare, LuX } from "react-icons/lu";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";

const currentWindow = getCurrentWindow();

export default function WindowControls() {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <ButtonWithIcon
        btnSize="sm"
        label={t("window.close")}
        onClick={() => currentWindow.close()}
        icon={<LuX size={16} />}
      />
      <ButtonWithIcon
        btnSize="sm"
        label={t("window.maximize")}
        onClick={() => currentWindow.toggleMaximize()}
        icon={<LuSquare size={13} />}
      />
      <ButtonWithIcon
        btnSize="sm"
        label={t("window.minimize")}
        onClick={() => currentWindow.minimize()}
        icon={<LuMinus size={16} />}
      />
    </div>
  );
}
