import clsx from "clsx";
import type { ReactNode } from "react";

/** Tailwind UI "constrained with padded content". */
export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={clsx("mx-auto max-w-6xl px-4 sm:px-6 lg:px-8", className)}>{children}</div>
  );
}

export function PageHeading({
  eyebrow,
  title,
  children
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="pt-12 pb-8 sm:pt-16">
      {eyebrow ? (
        <p className="mb-2 text-sm font-semibold tracking-widest text-yellow-700 uppercase dark:text-yellow-400">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="text-4xl font-black tracking-tight text-balance sm:text-5xl">{title}</h1>
      {children ? (
        <div className="mt-4 max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">{children}</div>
      ) : null}
    </div>
  );
}

export function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-950/10 pb-4 dark:border-white/10">
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      {action}
    </div>
  );
}
