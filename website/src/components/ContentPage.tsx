import type { ReactNode } from "react";
import { useTitle } from "../hooks/useTitle";
import { Container, PageHeading } from "./Container";

/** A page of fixed text, with an optional photo above it. */
export function ContentPage({
  eyebrow,
  title,
  image,
  children,
  after
}: {
  eyebrow: string;
  title: string;
  image?: { src: string; alt: string };
  children: ReactNode;
  after?: ReactNode;
}) {
  useTitle(title);

  return (
    <Container className="pb-20">
      <PageHeading eyebrow={eyebrow} title={title} />
      {image ? (
        <img {...image} className="mb-10 max-h-[28rem] w-full rounded-3xl object-cover" />
      ) : null}
      <div className="rich-text max-w-3xl text-lg">{children}</div>
      {after}
    </Container>
  );
}
