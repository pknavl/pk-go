/** Twenty slides of twenty seconds: the format, drawn as a progress bar that keeps time. */
export function SlideBar() {
  return (
    <div aria-hidden="true" className="flex gap-1">
      {Array.from({ length: 20 }, (_, index) => (
        <span key={index} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
          <span
            className="block size-full origin-left bg-yellow-400 motion-safe:scale-x-0 motion-safe:animate-[slide-tick_20s_linear_forwards]"
            style={{ animationDelay: `${index * 20}s` }}
          />
        </span>
      ))}
    </div>
  );
}
