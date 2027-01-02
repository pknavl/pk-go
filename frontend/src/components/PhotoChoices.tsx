import clsx from "clsx";

/** Pictures already held of someone, to pick one of again. */
export function PhotoChoices({
  photos,
  disabled,
  chosen,
  onChoose
}: {
  photos: string[];
  disabled?: boolean;
  /** The one in use, where the choice is kept on screen. */
  chosen?: string;
  onChoose: (url: string) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-3">
      {photos.map((url, index) => (
        <button
          key={url}
          type="button"
          disabled={disabled}
          aria-label={`Use earlier photo ${index + 1}`}
          aria-pressed={chosen === undefined ? undefined : chosen === url}
          className={clsx(
            "cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            chosen === url && "outline-2 outline-offset-2 outline-accent"
          )}
          onClick={() => onChoose(url)}
        >
          <img src={url} alt="" loading="lazy" className="size-20 rounded-lg object-cover" />
        </button>
      ))}
    </div>
  );
}
