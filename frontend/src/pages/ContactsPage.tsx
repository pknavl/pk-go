import { faAddressBook } from "@fortawesome/free-solid-svg-icons";
import { EmptyState, PageHeader } from "../components/ui";

export default function ContactsPage() {
  return (
    <>
      <PageHeader title="Contacts" />
      <EmptyState icon={faAddressBook}>Contacts are coming soon.</EmptyState>
    </>
  );
}
