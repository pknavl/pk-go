import { getPublicApiUrl, type PublicPresenter } from "../lib/api";
import { RichHtml } from "./RichHtml";

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Tailwind UI stacked list, with a portrait beside each bio. */
export function PresenterList({ presenters }: { presenters: PublicPresenter[] }) {
  return (
    <ol role="list" className="divide-y divide-zinc-950/10 dark:divide-white/10">
      {presenters.map((presenter, index) => (
        <li
          key={`${index}-${presenter.displayName}`}
          className="flex flex-col gap-5 py-8 first:pt-0 sm:flex-row"
        >
          <div className="relative size-28 shrink-0 overflow-hidden rounded-2xl bg-zinc-200 dark:bg-zinc-800">
            <span
              aria-hidden="true"
              className="flex size-full items-center justify-center text-2xl font-bold text-zinc-500"
            >
              {initials(presenter.displayName)}
            </span>
            {presenter.headshotUrl ? (
              <img
                // A path is served by the public API.
                src={
                  presenter.headshotUrl.startsWith("/")
                    ? `${getPublicApiUrl()}${presenter.headshotUrl}`
                    : presenter.headshotUrl
                }
                alt={`${presenter.displayName} headshot`}
                loading="lazy"
                className="absolute inset-0 size-full object-cover"
                // They may have no Gravatar.
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xl font-bold">{presenter.displayName}</h3>
            {presenter.presentationTitle ? (
              <p className="font-medium text-yellow-700 dark:text-yellow-400">
                “{presenter.presentationTitle}”
              </p>
            ) : null}
            {presenter.bio ? (
              <RichHtml html={presenter.bio} className="mt-3 text-zinc-700 dark:text-zinc-300" />
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
