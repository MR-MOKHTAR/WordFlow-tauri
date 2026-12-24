import { memo, MouseEvent, ReactNode, useCallback, useEffect } from "react";
import { MdOutlineClose } from "react-icons/md";
import { useTranslation } from "react-i18next";
import ButtonWithIcon from "./Buttons/ButtonWithIcon";

type ModalProps = {
  children: ReactNode;
  contentSize?:
    | "xs"
    | "sm"
    | "md"
    | "lg"
    | "xl"
    | "2xl"
    | "3xl"
    | "4xl"
    | "5xl";
  onClose?: () => void;
  hasXbtn?: boolean;
};

const sizeValues: Record<NonNullable<ModalProps["contentSize"]>, number> = {
  xs: 320,
  sm: 384,
  md: 448,
  lg: 512,
  xl: 578,
  "2xl": 672,
  "3xl": 768,
  "4xl": 896,
  "5xl": 1024,
};

const MyModal = memo(function MyModal({
  children,
  contentSize = "sm",
  onClose,
  hasXbtn = true,
}: ModalProps) {
  const { t } = useTranslation();
  const stopClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => e.stopPropagation(),
    [],
  );

  useEffect(() => {
    if (!onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative w-full animate-pop-in rounded-panel bg-pop p-5 text-ink shadow-panel"
        style={{ maxWidth: sizeValues[contentSize] }}
        onClick={stopClick}
      >
        {hasXbtn && onClose && (
          <div className="mb-1 flex justify-end">
            <ButtonWithIcon
              btnSize="sm"
              onClick={onClose}
              label={t("common.close")}
              icon={<MdOutlineClose size={18} />}
            />
          </div>
        )}
        {children}
      </div>
    </div>
  );
});

export default MyModal;
