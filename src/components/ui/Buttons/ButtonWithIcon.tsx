import { forwardRef, memo } from "react";
import clsx from "clsx";

type ButtonVariant = "default" | "delete" | "success";

interface ButtonWithIconProps {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  btnSize?: "sm" | "md" | "lg";
  shape?: "sm" | "md" | "lg" | "xl" | "full";
  variant?: ButtonVariant;
  icon: React.ReactNode;
  className?: string;
  /** Read out by screen readers. Give it whenever the icon stands alone. */
  label?: string;
  /** Pressed look, e.g. "bold" while the cursor is in bold text. */
  active?: boolean;
  disabled?: boolean;
}

const sizes = {
  sm: "size-(--control-size)",
  md: "size-[30px]",
  lg: "size-[36px]",
};

const shapes = {
  sm: "rounded-[4px]",
  md: "rounded-control",
  lg: "rounded-[8px]",
  xl: "rounded-[12px]",
  full: "rounded-full",
};

const variants: Record<ButtonVariant, string> = {
  default: "text-(--control-ink) hover:bg-(--control-hover)",
  delete: "text-(--control-ink) hover:bg-danger/10 hover:text-danger",
  success: "text-success hover:bg-success/10",
};

/** Colours come from the --control-* variables in index.css. */
const ButtonWithIcon = forwardRef<HTMLButtonElement, ButtonWithIconProps>(
  function ButtonWithIcon(
    {
      onClick,
      btnSize = "md",
      shape = "md",
      variant = "default",
      icon,
      className,
      label,
      active,
      disabled,
      ...rest
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active}
        className={clsx(
          "flex shrink-0 items-center justify-center transition-colors duration-100",
          "disabled:pointer-events-none disabled:opacity-40",
          sizes[btnSize],
          shapes[shape],
          active
            ? "bg-(--control-active) text-(--control-active-ink)"
            : variants[variant],
          className,
        )}
        {...rest}
      >
        {icon}
      </button>
    );
  },
);

export default memo(ButtonWithIcon);
