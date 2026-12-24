import type { ReactNode } from "react";
import Tooltip from "../ui/Tooltip";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";

type ToolButtonProps = {
  label: string;
  shortcut?: string;
  icon: ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
};

/** Icon button with its name, and its shortcut if it has one, in a tooltip. */
export default function ToolButton({
  label,
  shortcut,
  icon,
  onClick,
  active,
  disabled,
}: ToolButtonProps) {
  return (
    <Tooltip
      delay={500}
      content={
        shortcut ? (
          <>
            {label} <bdi className="opacity-70">{shortcut}</bdi>
          </>
        ) : (
          label
        )
      }
    >
      <ButtonWithIcon
        btnSize="sm"
        label={label}
        icon={icon}
        onClick={onClick}
        active={active}
        disabled={disabled}
      />
    </Tooltip>
  );
}
