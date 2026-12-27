import { Button } from "../components/catalyst/button";
import { PageHeader } from "../components/ui";

export default function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" />
      <Button href="/">Go home</Button>
    </>
  );
}
