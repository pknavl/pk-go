import { ContentPage } from "../components/ContentPage";
import { ProposalEmail } from "../components/ProposalEmail";
import { ProposalForm } from "../components/ProposalForm";
import { useLoad } from "../hooks/useLoad";
import { fetchProposalsOpen } from "../lib/api";

/** The form, unless it has been shut. If that can't be asked, the form decides on sending. */
function Proposals() {
  const { data: open, failed } = useLoad(fetchProposalsOpen, "proposals");

  if (open === undefined && !failed) {
    return <p className="mt-3 text-zinc-500">Loading…</p>;
  }
  if (open === false) {
    return (
      <p className="mt-3 text-zinc-600 dark:text-zinc-400">
        We’re not accepting proposals through the website just now. We’d still love to hear from
        you: email <ProposalEmail />.
      </p>
    );
  }

  return (
    <>
      <p className="mt-3 mb-10 text-zinc-600 dark:text-zinc-400">
        Whether you are a seasoned professional, brand new to the stage, or your experience falls
        somewhere in between, PechaKucha Asheville has a team of volunteers who are stoked that
        you’re interested in presenting! We guarantee that this format is going to challenge and
        inspire you like no other public speaking you’ve ever done. The good news is we are here to
        guide you! Completing this form will help you form your ideas, and we’ll work together from
        here on out to help you deliver a great 20x20 presentation!
      </p>
      <ProposalForm />
    </>
  );
}

export default function PresentPage() {
  return (
    <ContentPage
      eyebrow="Present"
      title="Be a presenter"
      image={{
        src: "/images/presenter.webp",
        alt: "A presenter on stage beside their slide, facing the audience"
      }}
      after={
        <section aria-labelledby="proposal" className="mt-12 max-w-3xl">
          <h2 id="proposal" className="text-2xl font-bold tracking-tight">
            Submit a proposal
          </h2>
          <Proposals />
        </section>
      }
    >
      <p>We want to see what you have to say!</p>
      <p>Be a presenter at an upcoming PechaKucha Night!</p>
    </ContentPage>
  );
}
