import { Button } from "../components/catalyst/button";
import { PageHeader } from "../components/ui";

export default function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" description="That address doesn't match any page." />
      <Button href="/">Go home</Button>
    </>
  );
}
