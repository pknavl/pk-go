import { faLightbulb } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Field, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Select } from "../components/catalyst/select";
import { Table, TableBody, TableCell, TableHead, TableRow } from "../components/catalyst/table";
import { ProposalStatusBadge } from "../components/ProposalStatusBadge";
import { WebsiteForm } from "./proposals/WebsiteForm";
import { EmptyState, Loaded, PageHeader, Sort, SortHeader, StatusBadge } from "../components/ui";
import { useResource } from "../hooks/useResource";
import { listProposals, ProposalRecord } from "../lib/api";
import { formatDate } from "../lib/dates";
import { handledBy, proposalStatuses } from "../lib/proposals";

type SortKey = "title" | "name" | "status" | "submitted" | "who";

const statusOrder = Object.keys(proposalStatuses);

const compare: Record<SortKey, (left: ProposalRecord, right: ProposalRecord) => number> = {
  title: (left, right) => left.title.localeCompare(right.title),
  name: (left, right) => left.name.localeCompare(right.name),
  status: (left, right) => statusOrder.indexOf(left.status) - statusOrder.indexOf(right.status),
  submitted: (left, right) => left.submittedAt.localeCompare(right.submittedAt),
  who: (left, right) => handledBy(left).localeCompare(handledBy(right))
};

export default function ProposalsPage() {
  const { api } = useSignedIn();
  const resource = useResource(() => listProposals(api), "", {
    live: ["proposals", "tasks", "users"]
  });
  // Filters live in the address, so that coming back from a proposal keeps them.
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState<Sort<SortKey>>({ key: "submitted", direction: "desc" });
  const status = params.get("status") ?? "";
  const who = params.get("who") ?? "";
  const search = params.get("q") ?? "";
  const query = search.trim().toLowerCase();

  function setFilter(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) {
          next.set(name, value);
        } else {
          next.delete(name);
        }
        return next;
      },
      { replace: true }
    );
  }

  return (
    <>
      <PageHeader title="Proposals" description="Talks offered through the website" />
      <WebsiteForm />
      <Loaded resource={resource}>
        {({ proposals }) => {
          const shown = proposals
            .filter(
              (proposal) =>
                (!status || proposal.status === status) &&
                (!who ||
                  (who === "nobody"
                    ? proposal.handledBy.length === 0
                    : proposal.handledBy.some((person) => person.userId === who))) &&
                `${proposal.title} ${proposal.name} ${proposal.email}`.toLowerCase().includes(query)
            )
            .sort((left, right) => {
              const order = compare[sort.key](left, right);
              return sort.direction === "asc" ? order : -order;
            });

          const organizers = new Map(
            proposals.flatMap((proposal) =>
              proposal.handledBy.map((person) => [person.userId, person.displayName] as const)
            )
          );

          return (
            <>
              <div className="mb-4 flex flex-wrap gap-4">
                <Field className="w-full max-w-md">
                  <Label>Search</Label>
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setFilter("q", e.target.value)}
                  />
                </Field>
                <Field className="w-full max-w-56">
                  <Label>Status</Label>
                  <Select value={status} onChange={(e) => setFilter("status", e.target.value)}>
                    <option value="">Any status</option>
                    {Object.entries(proposalStatuses).map(([value, { label }]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field className="w-full max-w-56">
                  <Label>Handled by</Label>
                  <Select value={who} onChange={(e) => setFilter("who", e.target.value)}>
                    <option value="">Anyone</option>
                    <option value="nobody">Nobody</option>
                    {[...organizers]
                      .sort((left, right) => left[1].localeCompare(right[1]))
                      .map(([userId, name]) => (
                        <option key={userId} value={userId}>
                          {name}
                        </option>
                      ))}
                  </Select>
                </Field>
              </div>
              {shown.length === 0 ? (
                <EmptyState icon={faLightbulb}>
                  {proposals.length === 0 ? "No proposals yet." : "No proposals match."}
                </EmptyState>
              ) : (
                <Table>
                  <TableHead>
                    <TableRow>
                      <SortHeader column="title" sort={sort} onSort={setSort}>
                        Title
                      </SortHeader>
                      <SortHeader column="name" sort={sort} onSort={setSort}>
                        From
                      </SortHeader>
                      <SortHeader column="submitted" sort={sort} onSort={setSort}>
                        Submitted
                      </SortHeader>
                      <SortHeader column="status" sort={sort} onSort={setSort}>
                        Status
                      </SortHeader>
                      <SortHeader column="who" sort={sort} onSort={setSort}>
                        Handled by
                      </SortHeader>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {shown.map((proposal) => (
                      <TableRow
                        key={proposal.proposalId}
                        href={`/proposals/${proposal.proposalId}`}
                        title={proposal.title}
                      >
                        <TableCell className="font-medium whitespace-normal">
                          {proposal.title}
                        </TableCell>
                        <TableCell>
                          {proposal.name}{" "}
                          {proposal.contact?.archivedAt ? <StatusBadge status="archived" /> : null}
                        </TableCell>
                        <TableCell>{formatDate(proposal.submittedAt)}</TableCell>
                        <TableCell>
                          <ProposalStatusBadge status={proposal.status} />
                        </TableCell>
                        <TableCell>{handledBy(proposal) || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
