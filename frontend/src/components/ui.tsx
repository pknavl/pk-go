import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faCircleExclamation,
  faCircleQuestion,
  faRotateRight,
  faSort,
  faSortDown,
  faSortUp,
  faSpinner
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon, FontAwesomeIconProps } from "@fortawesome/react-fontawesome";
import * as Headless from "@headlessui/react";
import clsx from "clsx";
import { ComponentProps, ReactNode, useId, useState } from "react";
import type { Resource } from "../hooks/useResource";
import { label } from "../lib/format";
import { Badge } from "./catalyst/badge";
import { DraftNotice } from "./DraftNotice";
import { Tip } from "./Tip";
import { Button } from "./catalyst/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogDescription,
  DialogTitle
} from "./catalyst/dialog";
import { Field, Label } from "./catalyst/fieldset";
import { Subheading } from "./catalyst/heading";
import { Link } from "./catalyst/link";
import { TableHeader } from "./catalyst/table";
import { Text } from "./catalyst/text";

/** A Font Awesome icon that Catalyst components size and color like their own. */
export function Icon(props: FontAwesomeIconProps) {
  return <FontAwesomeIcon data-slot="icon" {...props} />;
}

export function PageHeader({
  title,
  description,
  children
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-950/10 pb-6 dark:border-white/10">
      <div className="min-w-0">
        <h1 className="text-3xl/10 font-bold tracking-tight text-accent sm:text-4xl/11">{title}</h1>
        {description ? <Text className="mt-1">{description}</Text> : null}
      </div>
      {children ? <div className="flex flex-wrap gap-3">{children}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  description,
  actions,
  className,
  children
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();

  return (
    <section
      aria-labelledby={id}
      className={clsx(
        "min-w-0 rounded-xl border border-zinc-950/10 p-4 sm:p-6 dark:border-white/10",
        className
      )}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Subheading id={id}>{title}</Subheading>
          {description ? <Text>{description}</Text> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Loading({ what = "Loading" }: { what?: string }) {
  return (
    <p role="status" className="flex items-center gap-3 py-8 text-sm text-zinc-500">
      <FontAwesomeIcon icon={faSpinner} spin />
      {what}…
    </p>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="mb-6 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 p-4 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300"
    >
      <FontAwesomeIcon icon={faCircleExclamation} />
      <span className="min-w-0 flex-1 break-words">{message}</span>
      {onRetry ? (
        <Button outline onClick={onRetry}>
          <Icon icon={faRotateRight} />
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** Shows a spinner or error until the resource has data. */
export function Loaded<T>({
  resource,
  children
}: {
  resource: Resource<T>;
  children: (data: T) => ReactNode;
}) {
  const { data, error, loading, reload } = resource;

  return (
    <>
      {error ? <ErrorNotice message={error} onRetry={() => void reload()} /> : null}
      {data !== undefined ? children(data) : loading ? <Loading /> : null}
    </>
  );
}

export function EmptyState({ icon, children }: { icon: IconDefinition; children: ReactNode }) {
  return (
    <div className="rounded-lg border-2 border-dashed border-zinc-950/10 px-6 py-8 text-center dark:border-white/10">
      <FontAwesomeIcon icon={icon} className="mb-2 size-6 text-zinc-400" />
      <Text>{children}</Text>
    </div>
  );
}

type BadgeColor = ComponentProps<typeof Badge>["color"];

const statusColors: Record<string, BadgeColor> = {
  active: "green",
  completed: "green",
  confirmed: "green",
  paid: "blue",
  reimbursed: "green",
  submitted: "amber",
  invited: "blue",
  planned: "blue",
  in_progress: "blue",
  claimed: "blue",
  open: "amber",
  pending: "amber",
  prospective: "zinc",
  declined: "red",
  withdrew: "red",
  cancelled: "red",
  deactivated: "red",
  dismissed: "zinc",
  expired: "zinc"
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge color={statusColors[status] ?? "zinc"}>{label(status)}</Badge>;
}

// Buttons and dialogs are used through these, so that they look the same everywhere. Lint
// rejects a plain Button or a Catalyst Dialog anywhere else.

// Button or link, without the style, which each of these settles. TypeScript can't follow
// the style added back onto Catalyst's union of the two, hence the cast.
type ActionProps = ComponentProps<typeof Button>;
const Action = Button as unknown as (props: Record<string, unknown>) => ReactNode;

/** A text action on one row or item of a list. */
export function RowButton(props: ActionProps) {
  return <Action {...(props as unknown as Record<string, unknown>)} outline />;
}

/** An action shown as an icon alone, which therefore has to be named. */
export function IconButton(props: ActionProps & { "aria-label": string }) {
  return <Action {...(props as unknown as Record<string, unknown>)} plain />;
}

type DialogSize = ComponentProps<typeof Dialog>["size"];

/** A popup to read, closed with a button after any other actions. */
export function InfoDialog({
  open,
  onClose,
  title,
  description,
  size,
  actions,
  children
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  size?: DialogSize;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose} size={size}>
      <DialogTitle>{title}</DialogTitle>
      {description ? <DialogDescription>{description}</DialogDescription> : null}
      {children ? <DialogBody>{children}</DialogBody> : null}
      <DialogActions>
        {actions}
        <Button outline onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Says that a dialog opened with what had been typed in it before. */
function RestoredNotice({ draft }: { draft: { dirty: boolean } }) {
  // Judged as the dialog opens, so that typing now doesn't count.
  const [restored] = useState(draft.dirty);
  return restored && draft.dirty ? (
    <Text role="status">Restored what you typed before. Cancel discards it.</Text>
  ) : null;
}

/** A popup that asks for something: to fill in a form, or to confirm an action. */
export function FormDialog({
  open,
  onClose,
  title,
  submitLabel,
  cancelLabel = "Cancel",
  size,
  busy,
  onSubmit,
  draft,
  labels,
  secondary,
  children
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  submitLabel: string;
  /** Another way of going ahead, shown beside the main one. */
  secondary?: { label: string; onClick: () => void };
  cancelLabel?: string;
  size?: DialogSize;
  busy: boolean;
  onSubmit: () => void;
  /** What has been typed here. Cancel throws it away; other ways of closing keep it. */
  draft?: ComponentProps<typeof DraftNotice>["draft"];
  /** What its fields are called. */
  labels?: Record<string, string>;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose} size={size}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // Portals still bubble to React ancestors, which may be another form.
          event.stopPropagation();
          onSubmit();
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogBody className="space-y-6">
          {children}
          {draft ? <RestoredNotice draft={draft} /> : null}
          {draft ? <DraftNotice draft={draft} labels={labels} /> : null}
        </DialogBody>
        <DialogActions>
          <Button
            plain
            onClick={() => {
              draft?.discard();
              onClose();
            }}
          >
            {cancelLabel}
          </Button>
          {secondary ? (
            <Button outline disabled={busy} onClick={secondary.onClick}>
              {secondary.label}
            </Button>
          ) : null}
          <Button type="submit" disabled={busy}>
            {submitLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function FileField({
  label: text,
  accept,
  onFile,
  onFiles,
  disabled,
  inputKey
}: {
  label: string;
  accept: string;
  onFile?: (file: File) => void;
  /** Allows choosing several at once. */
  onFiles?: (files: File[]) => void;
  disabled?: boolean;
  /** Change it to clear the chosen file. */
  inputKey?: number;
}) {
  return (
    <Field disabled={disabled}>
      <Label>{text}</Label>
      <Headless.Input
        key={inputKey}
        data-slot="control"
        type="file"
        accept={accept}
        multiple={Boolean(onFiles)}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length === 0) {
            return;
          }
          if (onFiles) {
            onFiles(files);
          } else {
            onFile?.(files[0]!);
          }
        }}
        className="block w-full text-sm text-zinc-500 file:mr-4 file:rounded-lg file:border file:border-zinc-950/10 file:bg-transparent file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-zinc-950 dark:file:border-white/15 dark:file:text-white"
      />
    </Field>
  );
}

export function Tabs({
  label: name,
  tabs,
  current
}: {
  label: string;
  tabs: { href: string; name: string }[];
  current: string;
}) {
  return (
    <nav aria-label={name} className="mb-8 border-b border-zinc-950/10 dark:border-white/10">
      <ul className="-mb-px flex flex-wrap gap-x-6">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              href={tab.href}
              aria-current={tab.href === current ? "page" : undefined}
              className={clsx(
                "block border-b-2 py-3 text-sm font-medium whitespace-nowrap",
                tab.href === current
                  ? "border-zinc-950 text-zinc-950 dark:border-white dark:text-white"
                  : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-700 dark:hover:text-zinc-300"
              )}
            >
              {tab.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A question mark that explains something on hover, focus or tap. */
export function InfoTip({ label: name, children }: { label: string; children: ReactNode }) {
  return (
    <Tip label={name} content={children} className="cursor-help text-zinc-400">
      <FontAwesomeIcon icon={faCircleQuestion} />
    </Tip>
  );
}

export interface Sort<K extends string> {
  key: K;
  direction: "asc" | "desc";
}

/** A column header that sorts ascending, then descending on the next click. */
export function SortHeader<K extends string>({
  column,
  sort,
  onSort,
  children,
  after
}: {
  column: K;
  sort: Sort<K>;
  onSort: (sort: Sort<K>) => void;
  children: ReactNode;
  after?: ReactNode;
}) {
  const active = sort.key === column;
  const ascending = sort.direction === "asc";

  return (
    <TableHeader aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}>
      <span className="inline-flex items-center gap-2">
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-2"
          onClick={() => onSort({ key: column, direction: active && ascending ? "desc" : "asc" })}
        >
          {children}
          <FontAwesomeIcon icon={active ? (ascending ? faSortUp : faSortDown) : faSort} />
        </button>
        {after}
      </span>
    </TableHeader>
  );
}
