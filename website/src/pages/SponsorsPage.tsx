import { Button } from "../components/catalyst/button";
import { SectionHeading } from "../components/Container";
import type { PublicSponsor } from "../lib/api";
import { safeUrl } from "../lib/format";
import { useSite } from "../site";
import { ContentPage } from "../components/ContentPage";

const tiers = [
  {
    name: "Community Sponsor",
    price: "$85 a night or $315 a year",
    saving: "8%",
    benefits: [
      "Your business or organization is mentioned twice during the evening: at the beginning and at intermission.",
      "Your logo is featured on a sponsors’ slide that shows at least 6 times throughout the evening.",
      "We post one “sponsor spotlight” on social media in the weeks before the event.",
      "You receive two free tickets (eight a year)."
    ]
  },
  {
    name: "Organizing Sponsor",
    price: "$200 a night or $725 a year",
    saving: "11%",
    benefits: [
      "Your business or organization is mentioned twice during the evening: at the beginning, with a 30-second blurb, and at intermission.",
      "Your logo is featured on a sponsors’ slide that shows at least 6 times throughout the evening.",
      "Your logo is printed in our program.",
      "We post two “sponsor spotlights” on social media in the weeks before the event.",
      "You receive four free tickets (16 a year)."
    ]
  },
  {
    name: "Presenting Sponsor",
    price: "$450 a night or $1,500 a year",
    saving: "17%",
    benefits: [
      "Your business or organization is mentioned twice during the evening, with a 30-second blurb at the beginning and at intermission.",
      "Your logo is featured on a sponsors’ slide, and on your own slide with a blurb and imagery, which shows at least 6 times throughout the evening.",
      "Your logo is printed in our program.",
      "We post three “sponsor spotlights” on social media in the weeks before the event.",
      "You receive six free tickets (24 a year)."
    ]
  }
];

/** Tailwind UI "three tiers" pricing. */
function Tiers() {
  return (
    <ul role="list" className="mt-12 grid gap-6 lg:grid-cols-3">
      {tiers.map((tier) => (
        <li key={tier.name} className="rounded-3xl p-8 ring-1 ring-zinc-950/10 dark:ring-white/10">
          <h2 className="text-lg font-bold">{tier.name}</h2>
          <p className="mt-2 text-2xl font-black tracking-tight">{tier.price}</p>
          <p className="text-sm text-zinc-500">A year saves {tier.saving}</p>
          <ul className="mt-6 list-disc space-y-3 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
            {tier.benefits.map((benefit) => (
              <li key={benefit}>{benefit}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Tailwind UI "logo cards" grid list. */
function SponsorCard({ sponsor }: { sponsor: PublicSponsor }) {
  const url = safeUrl(sponsor.url);

  return (
    <li className="flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-950/10 dark:bg-zinc-900 dark:ring-white/10">
      {sponsor.logoUrl ? (
        <div className="bg-white p-6">
          <img
            src={sponsor.logoUrl}
            alt={`${sponsor.name} logo`}
            loading="lazy"
            className="h-28 w-full object-contain"
          />
        </div>
      ) : null}
      <div className="flex-1 border-t border-zinc-950/5 p-6 dark:border-white/10">
        <h3 className="text-lg font-bold">
          {url ? (
            <a href={url} target="_blank" rel="noreferrer" className="hover:underline">
              {sponsor.name}
            </a>
          ) : (
            sponsor.name
          )}
        </h3>
        {sponsor.tier ? (
          <p className="text-sm font-semibold text-yellow-700 dark:text-yellow-400">
            {sponsor.tier}
          </p>
        ) : null}
        {sponsor.blurb ? (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{sponsor.blurb}</p>
        ) : null}
      </div>
    </li>
  );
}

export default function SponsorsPage() {
  const { sponsors } = useSite();

  return (
    <ContentPage
      eyebrow="Sponsors"
      title="Put your name behind a good night"
      image={{ src: "/images/audience.webp", alt: "The crowd at a PechaKucha Night" }}
      after={
        <>
          <Tiers />
          <Button color="yellow" className="mt-8" href="mailto:talk@pechakuchaavl.org">
            I want to sponsor
          </Button>
          <section className="mt-16">
            <SectionHeading title="Current sponsors" />
            {sponsors.length > 0 ? (
              <ul role="list" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {sponsors.map((sponsor) => (
                  <SponsorCard key={sponsor.name} sponsor={sponsor} />
                ))}
              </ul>
            ) : (
              <p className="text-zinc-500">Sponsor list coming soon.</p>
            )}
          </section>
        </>
      }
    >
      <p>We want you to tell our next PechaKucha Night audience a bit about yourself.</p>
      <p>
        PechaKucha Nights bring 150–200 people together every three months for a night of learning,
        conversation, community, and fun. PechaKucha (or “chit-chat” in Japanese) is an opportunity
        for attendees to watch, listen, laugh, drink, and talk.
      </p>
      <p>
        Our audiences are engaged, enthusiastic, educated, and open-minded. Ticket-holders are
        interested in a wide range of topics, and we have their attention for two hours on a Friday
        night, four times a year.
      </p>
      <p>Do you have anything to say to them?</p>
    </ContentPage>
  );
}
