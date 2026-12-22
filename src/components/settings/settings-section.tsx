type SettingsSectionProps = {
  /** Also where a link to this section goes. */
  id: string;
  title: string;
  description: React.ReactNode;
  children: React.ReactNode;
};

/** What a group of settings is for on one side, the settings on the other. */
export function SettingsSection({ id, title, description, children }: SettingsSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid scroll-mt-20 gap-x-10 gap-y-4 border-t pt-6 first:border-t-0 first:pt-0 xl:grid-cols-[16rem_minmax(0,42rem)]"
    >
      <div className="flex max-w-prose flex-col gap-1">
        <h2 id={`${id}-title`} className="font-medium">
          {title}
        </h2>
        <div className="text-sm text-pretty text-muted-foreground">{description}</div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
