import { ContentPage } from "../components/ContentPage";
import { PresenterList } from "../components/Presenters";
import { useSite } from "../site";

export default function OrganizersPage() {
  const { organizers } = useSite();

  return (
    <ContentPage
      eyebrow="Organizers"
      title="The people behind the nights"
      after={
        <div className="mt-12">
          <PresenterList
            presenters={organizers.map(({ photoUrl, ...organizer }) => ({
              ...organizer,
              headshotUrl: photoUrl
            }))}
          />
        </div>
      }
    >
      <p>
        PechaKucha Asheville is volunteer-organized and sustained. These are the incredible people
        that make PechaKucha Nights happen!
      </p>
    </ContentPage>
  );
}
