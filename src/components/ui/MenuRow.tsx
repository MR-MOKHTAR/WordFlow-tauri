import type { ReactNode } from "react";
import clsx from "clsx";

type MenuRowProps = {
  children: ReactNode;
  onClick: () => void;
  icon?: ReactNode;
  selected?: boolean;
  danger?: boolean;
};

/** One row of a menu. */
export default function MenuRow({
  children,
  onClick,
  icon,
  selected,
  danger,
}: MenuRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected || undefined}
      className={clsx(
        "flex w-full items-center gap-2.5 rounded-control px-2.5 py-1.5 text-start text-sm transition-colors duration-100",
        danger
          ? "text-danger hover:bg-danger/10"
          : selected
            ? "bg-accent-soft text-accent-text"
            : "text-ink hover:bg-hover",
      )}
    >
      {icon && <span className="shrink-0 text-base">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}
