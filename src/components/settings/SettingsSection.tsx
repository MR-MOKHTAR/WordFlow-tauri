import type { ReactNode } from "react";

type SettingsSectionProps = {
  title: string;
  children: ReactNode;
};

/** One titled block of the settings panel. */
export default function SettingsSection({
  title,
  children,
}: SettingsSectionProps) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}
