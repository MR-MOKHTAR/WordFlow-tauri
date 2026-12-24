import { memo, useEffect } from "react";
import {
  MdCheckCircleOutline,
  MdErrorOutline,
  MdInfoOutline,
} from "react-icons/md";
import useToast from "../contexts/toast/useToast";

const icons = {
  success: <MdCheckCircleOutline className="text-success" size={18} />,
  error: <MdErrorOutline className="text-danger" size={18} />,
  info: <MdInfoOutline className="text-accent-text" size={18} />,
};

function Toast() {
  const { isShowToast, setIsShowToast, toast } = useToast();

  useEffect(() => {
    if (!isShowToast) return;
    const timer = setTimeout(
      () => setIsShowToast(false),
      toast.duration ?? 3000,
    );
    return () => clearTimeout(timer);
  }, [isShowToast, setIsShowToast, toast]);

  if (!isShowToast) return null;

  return (
    <div
      role="status"
      className="fixed end-4 top-[calc(var(--bar-height)+12px)] z-[1111] flex max-w-sm animate-pop-in items-center gap-2 rounded-panel bg-pop px-3 py-2 text-sm text-ink shadow-panel"
    >
      <span className="shrink-0">{icons[toast.type || "success"]}</span>
      <span>{toast.message}</span>
    </div>
  );
}

export default memo(Toast);
