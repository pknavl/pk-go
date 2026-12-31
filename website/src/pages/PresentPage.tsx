import { Button } from "../components/catalyst/button";
import { ContentPage } from "../components/ContentPage";

const proposalForm =
  "https://docs.google.com/forms/d/e/1FAIpQLSdRiK9HGXSLJb1V2AVy2_gP3ililgQaiyHs2z07gghzIzCGNw/viewform";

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
        <Button
          color="yellow"
          className="mt-8"
          href={proposalForm}
          target="_blank"
          rel="noreferrer"
        >
          Submit a proposal
        </Button>
      }
    >
      <p>We want to see what you have to say!</p>
      <p>Be a presenter at an upcoming PechaKucha Night!</p>
    </ContentPage>
  );
}
