import { memo, type ButtonHTMLAttributes, type ReactNode } from "react";
import clsx from "clsx";

type Color = "primary" | "secondary" | "info" | "success" | "error";
type Variant = "contained" | "outlined" | "text";

interface UnifiedButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color"> {
  variant?: Variant;
  color?: Color;
  size?: "small" | "medium" | "large";
  startIcon?: ReactNode;
  endIcon?: ReactNode;
}

const sizes = {
  small: "h-7 px-3 text-xs",
  medium: "h-9 px-4 text-sm",
  large: "h-10 px-5 text-base",
};

const neutral: Record<Variant, string> = {
  contained: "bg-ink text-surface hover:opacity-90",
  outlined: "border border-line-strong text-ink hover:bg-hover",
  text: "text-ink hover:bg-hover",
};

const colors: Record<Color, Record<Variant, string>> = {
  primary: {
    contained: "bg-accent text-on-accent hover:bg-accent-hover",
    outlined: "border border-accent-text text-accent-text hover:bg-accent-soft",
    text: "text-accent-text hover:bg-accent-soft",
  },
  secondary: neutral,
  info: neutral,
  success: {
    contained: "bg-success text-surface hover:opacity-90",
    outlined: "border border-success text-success hover:bg-success/10",
    text: "text-success hover:bg-success/10",
  },
  error: {
    contained: "bg-danger text-surface hover:opacity-90",
    outlined: "border border-danger text-danger hover:bg-danger/10",
    text: "text-danger hover:bg-danger/10",
  },
};

/** Button with a text label. */
const UnifiedButton = memo(function UnifiedButton({
  variant = "text",
  color = "primary",
  size = "medium",
  startIcon,
  endIcon,
  className,
  children,
  type = "button",
  ...rest
}: UnifiedButtonProps) {
  return (
    <button
      type={type}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-colors duration-100",
        "disabled:pointer-events-none disabled:opacity-40",
        sizes[size],
        colors[color][variant],
        className,
      )}
      {...rest}
    >
      {startIcon}
      {children}
      {endIcon}
    </button>
  );
});

export default UnifiedButton;
