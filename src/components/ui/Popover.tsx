import { cloneElement, useState, type ReactElement, type ReactNode } from "react";
import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
  type Placement,
} from "@floating-ui/react";
import clsx from "clsx";

type PopoverProps = {
  /** A button that forwards its ref, such as ButtonWithIcon. */
  trigger: ReactElement<Record<string, unknown>>;
  children: ReactNode | ((close: () => void) => ReactNode);
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  placement?: Placement;
  label: string;
  className?: string;
  /**
   * Finds what gets the focus when the panel closes. Called at that moment, not
   * while rendering. Defaults to the trigger.
   */
  returnFocusTo?: () => HTMLElement | null;
};

/** Small panel that opens next to a button: menus, colour pickers, settings. */
export default function Popover({
  trigger,
  children,
  open: controlledOpen,
  onOpenChange,
  placement = "bottom-start",
  label,
  className,
  returnFocusTo,
}: PopoverProps) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(6),
      flip(),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply: ({ availableHeight, elements }) => {
          elements.floating.style.maxHeight = `${availableHeight}px`;
        },
      }),
    ],
  });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: "dialog" }),
  ]);

  return (
    <>
      {cloneElement(
        trigger,
        getReferenceProps({ ref: refs.setReference, ...trigger.props }),
      )}
      {open && (
        <FloatingPortal>
          <FloatingFocusManager
            context={context}
            modal={false}
            returnFocus={
              returnFocusTo
                ? {
                    get current() {
                      return returnFocusTo();
                    },
                  }
                : true
            }
          >
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              aria-label={label}
              className={clsx(
                "thin-scrollbar z-[60] overflow-y-auto rounded-panel bg-pop p-1.5 text-sm text-ink shadow-panel outline-none",
                className,
              )}
              {...getFloatingProps({
                // The toolbar keeps the focus in the text, but fields in here
                // need it, and React passes their events on to the toolbar.
                onMouseDown: (e) => e.stopPropagation(),
              })}
            >
              {typeof children === "function"
                ? children(() => setOpen(false))
                : children}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
