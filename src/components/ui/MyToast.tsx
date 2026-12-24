import { memo, useEffect } from "react";
import {
  MdCheckCircleOutline,
  MdErrorOutline,
  MdInfoOutline,
} from "react-icons/md";
import { useToast } from "../../stores/toast";

const icons = {
  success: <MdCheckCircleOutline className="text-success" size={18} />,
  error: <MdErrorOutline className="text-danger" size={18} />,
  info: <MdInfoOutline className="text-accent-text" size={18} />,
};

function Toast() {
  const toast = useToast((s) => s.toast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => useToast.setState({ toast: null }),
      toast.duration,
    );
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      role="status"
      className="fixed end-4 top-[calc(var(--bar-height)+12px)] z-[1111] flex max-w-sm animate-pop-in items-center gap-2 rounded-panel bg-pop px-3 py-2 text-sm text-ink shadow-panel"
    >
      <span className="shrink-0">{icons[toast.type]}</span>
      <span>{toast.message}</span>
    </div>
  );
}

export default memo(Toast);
