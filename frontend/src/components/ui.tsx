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
import { createPortal } from "react-dom";
import type { Resource } from "../hooks/useResource";
import { label } from "../lib/format";
import { Badge } from "./catalyst/badge";
import { Button } from "./catalyst/button";
import { Dialog, DialogActions, DialogBody, DialogTitle } from "./catalyst/dialog";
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

export function FormDialog({
  open,
  onClose,
  title,
  submitLabel,
  busy,
  onSubmit,
  children
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  submitLabel: string;
  busy: boolean;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // Portals still bubble to React ancestors, which may be another form.
          event.stopPropagation();
          onSubmit();
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogBody className="space-y-6">{children}</DialogBody>
        <DialogActions>
          <Button plain onClick={onClose}>
            Cancel
          </Button>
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
    <nav
      aria-label={name}
      className="mb-8 border-b border-zinc-950/10 dark:border-white/10"
    >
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
  const id = useId();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const show = (element: HTMLElement) => {
    const { bottom, left } = element.getBoundingClientRect();
    setAt({ top: bottom + 6, left: Math.max(8, Math.min(left, window.innerWidth - 272)) });
  };
  const hide = () => setAt(null);

  return (
    <>
      <button
        type="button"
        aria-label={name}
        aria-describedby={at ? id : undefined}
        className="cursor-help text-zinc-400"
        onMouseEnter={(event) => show(event.currentTarget)}
        onMouseLeave={hide}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={hide}
        onClick={(event) => show(event.currentTarget)}
      >
        <FontAwesomeIcon icon={faCircleQuestion} />
      </button>
      {at
        ? // In the body, so that a scrolling table or dialog cannot clip it.
          createPortal(
            <span
              id={id}
              role="tooltip"
              style={at}
              className="pointer-events-none fixed z-100 w-64 rounded-lg bg-zinc-900 px-3 py-2 text-left text-xs/5 font-normal whitespace-normal text-white shadow-lg dark:bg-zinc-700"
            >
              {children}
            </span>,
            document.body
          )
        : null}
    </>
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
