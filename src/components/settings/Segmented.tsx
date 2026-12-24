import type { ReactNode } from "react";
import clsx from "clsx";

type SegmentedProps<T extends string> = {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; icon?: ReactNode }[];
};

/** Row of options where exactly one is chosen. */
export default function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex rounded-control bg-hover p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={clsx(
            "flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[5px] text-xs transition-colors duration-100",
            option.value === value
              ? "bg-surface font-medium text-accent-text"
              : "text-ink-muted hover:text-ink",
          )}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}
