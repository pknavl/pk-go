import { getSubscribeUrl } from "../lib/api";
import { Button } from "./catalyst/button";
import { Container } from "./Container";

export function SubscribeBand() {
  return (
    <section className="bg-yellow-400 text-zinc-950">
      <Container className="flex flex-col items-start justify-between gap-6 py-12 md:flex-row md:items-center">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Don't miss the next event</h2>
          <p className="mt-1">
            A few emails a year: lineups, tickets and calls for presenters. Nothing else.
          </p>
        </div>
        <Button color="dark" href={getSubscribeUrl()} target="_blank" rel="noreferrer">
          Join the mailing list
        </Button>
      </Container>
    </section>
  );
}
