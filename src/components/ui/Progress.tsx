/** Moving bar for work whose remaining time is not known. */
export default function Progress() {
  return (
    <div
      role="progressbar"
      className="relative h-1 w-full overflow-hidden rounded-full bg-accent-soft"
    >
      <span className="animate-progress absolute inset-y-0 w-1/3 rounded-full bg-accent" />
    </div>
  );
}
