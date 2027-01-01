import { Button } from "../components/catalyst/button";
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

export default function SponsorsPage() {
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
