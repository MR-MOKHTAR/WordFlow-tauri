import { Dispatch, SetStateAction, useCallback } from "react";
import { useTranslation } from "react-i18next";
import MyModal from "./MyModal";
import UnifiedButton from "./Buttons/UnifiedButton";

type DeleteModalProp = {
  onClose: Dispatch<SetStateAction<boolean>>;
  onConfirm: () => void;
  title?: string;
};

function DeleteModal({ onClose, onConfirm, title }: DeleteModalProp) {
  const { t } = useTranslation();
  const close = useCallback(() => onClose(false), [onClose]);
  return (
    <MyModal contentSize="sm" hasXbtn={false} onClose={close}>
      <h2 className="mb-2 font-bold">{t("delete.title", { title })}</h2>
      <p className="mb-5 text-sm leading-7 text-ink-muted">
        {t("delete.message")}
      </p>

      <div className="flex justify-end gap-2">
        <UnifiedButton onClick={close} color="info" variant="outlined">
          {t("common.cancel")}
        </UnifiedButton>
        <UnifiedButton
          autoFocus
          onClick={onConfirm}
          color="error"
          variant="contained"
        >
          {t("common.delete")}
        </UnifiedButton>
      </div>
    </MyModal>
  );
}

export default DeleteModal;
