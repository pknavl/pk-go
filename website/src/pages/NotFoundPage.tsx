import { Button } from "../components/catalyst/button";
import { Container, PageHeading } from "../components/Container";
import { useTitle } from "../hooks/useTitle";

/** Redirects are answered by CloudFront, so any other address that gets here leads nowhere. */
export default function NotFoundPage() {
  useTitle("Page not found");

  return (
    <Container className="pb-24">
      <PageHeading title="Page not found">
        That slide seems to have advanced without us.
      </PageHeading>
      <Button href="/">Back home</Button>
    </Container>
  );
}
