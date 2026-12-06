// Matches the open canvas, so arriving on one does not shift the page.
export function CanvasSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading canvas"
      className="relative flex-1 bg-[#fbfaf8] bg-[radial-gradient(circle,#dad6cf_1.2px,transparent_1.3px)] bg-size-[24px_24px] dark:bg-[#0d0e13] dark:bg-[radial-gradient(circle,#2a2c36_1.2px,transparent_1.3px)]"
    >
      <div className="absolute left-3 top-3 h-11 w-56 rounded-2xl border bg-popover" />
      <div className="absolute right-3 top-3 h-11 w-40 rounded-2xl border bg-popover" />
      <div className="absolute bottom-4 left-1/2 h-[50px] w-[min(92%,30rem)] -translate-x-1/2 rounded-2xl border bg-popover" />
    </div>
  );
}
