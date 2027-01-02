import { faChevronLeft } from "@fortawesome/free-solid-svg-icons";
import { useParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Field, Label } from "../components/catalyst/fieldset";
import { Link } from "../components/catalyst/link";
import { Select } from "../components/catalyst/select";
import { Text } from "../components/catalyst/text";
import { ProposalStatusBadge } from "../components/ProposalStatusBadge";
import { Icon, Loaded, PageHeader, Panel, StatusBadge } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { useDirectory } from "../hooks/useDirectory";
import { useResource } from "../hooks/useResource";
import {
  getProposal,
  patchTask,
  ProposalHistoryEntry,
  ProposalRecord,
  updateProposal
} from "../lib/api";
import { formatPhone } from "../lib/contact";
import { formatDateTime } from "../lib/dates";
import {
  heardFrom,
  historyText,
  handledBy,
  imagesDeadlineLabels,
  personHref,
  proposalStatuses,
  ProposalStatus,
  rehearsalLabels
} from "../lib/proposals";

function Answers({ answers }: { answers: [string, string | undefined][] }) {
  return (
    <dl className="space-y-4 text-sm/6">
      {answers.map(([question, answer]) => (
        <div key={question}>
          <dt className="font-medium text-zinc-500">{question}</dt>
          <dd className="break-words whitespace-pre-wrap">{answer || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Stands for several assignees, which the single picker cannot express. */
const SEVERAL = "several";

function Review({
  proposal,
  history,
  onSaved
}: {
  proposal: ProposalRecord;
  history: ProposalHistoryEntry[];
  onSaved: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const directory = useDirectory();
  const assigned = proposal.handledBy;
  const choices = [
    ...new Set([...directory.organizerIds, ...assigned.map((person) => person.userId)])
  ];
  const nameFor = (userId: string) =>
    assigned.find((person) => person.userId === userId)?.displayName ?? directory.nameFor(userId);

  const save = (change: () => Promise<unknown>) =>
    run(async () => {
      await change();
      await onSaved();
      return "Saved";
    });

  return (
    <Panel title="Review">
      <div className="flex flex-wrap gap-4">
        <Field className="w-full max-w-56" disabled={busy}>
          <Label>Status</Label>
          <Select
            value={proposal.status}
            onChange={(e) => {
              const status = e.target.value as ProposalStatus;
              void save(() =>
                updateProposal({ ...api, proposalId: proposal.proposalId, body: { status } })
              );
            }}
          >
            {Object.entries(proposalStatuses).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {proposal.hasReviewTask === false ? null : (
          <Field className="w-full max-w-56" disabled={busy}>
            <Label>Handled by</Label>
            <Select
              value={assigned.length > 1 ? SEVERAL : (assigned[0]?.userId ?? "")}
              onChange={(e) => {
                const userId = e.target.value;
                // Assigned as the task editor does it.
                void save(() =>
                  patchTask({
                    ...api,
                    taskId: proposal.taskId,
                    body: {
                      assigneeIds: userId ? [userId] : [],
                      assignmentMode: userId ? "assigned" : "claimable"
                    }
                  })
                );
              }}
            >
              <option value="">Nobody</option>
              {assigned.length > 1 ? <option value={SEVERAL}>{handledBy(proposal)}</option> : null}
              {choices.map((userId) => (
                <option key={userId} value={userId}>
                  {nameFor(userId)}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {history.length ? (
        <ul aria-label="History" className="mt-4 text-sm/6">
          {history.map((entry, index) => (
            <li key={index}>
              {historyText(entry)}{" "}
              <span className="text-zinc-500">· {formatDateTime(entry.at)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

function ProposalDetail({ proposalId }: { proposalId: string }) {
  const { api } = useSignedIn();
  const resource = useResource(() => getProposal({ ...api, proposalId }), "", {
    live: ["proposals", "tasks", "users"]
  });

  return (
    <>
      <Link href="/proposals" className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-500">
        <Icon icon={faChevronLeft} />
        All proposals
      </Link>
      <Loaded resource={resource}>
        {({ proposal, history }) => {
          const { contact } = proposal;

          return (
            <>
              <PageHeader
                title={proposal.title}
                description={`${proposal.name}, ${formatDateTime(proposal.submittedAt)}`}
              >
                <ProposalStatusBadge status={proposal.status} />
              </PageHeader>
              <div className="space-y-6">
                <Review proposal={proposal} history={history} onSaved={resource.reload} />
                <Panel title="The person">
                  {contact ? (
                    <Text className="mb-4">
                      On record as{" "}
                      <Link href={personHref(contact)} className="font-medium underline">
                        {contact.displayName}
                      </Link>{" "}
                      {contact.archivedAt ? <StatusBadge status="archived" /> : null}
                    </Text>
                  ) : null}
                  <Answers
                    answers={[
                      ["Name", proposal.name],
                      ["Email", proposal.email],
                      ["Phone", formatPhone(proposal.phone)],
                      ["What do you do?", proposal.occupation],
                      ["Company/Group Name", proposal.company],
                      ["How did you hear about us?", heardFrom(proposal)]
                    ]}
                  />
                </Panel>
                <Panel title="The proposal">
                  <Answers
                    answers={[
                      ["Presentation Title", proposal.title],
                      ["Topic", proposal.topic],
                      ["What's the point?", proposal.takeaway],
                      ["Submitting images", imagesDeadlineLabels[proposal.imagesDeadline]],
                      ["Rehearsals", rehearsalLabels[proposal.rehearsals]]
                    ]}
                  />
                </Panel>
              </div>
            </>
          );
        }}
      </Loaded>
    </>
  );
}

export default function ProposalDetailPage() {
  const { proposalId = "" } = useParams();

  return <ProposalDetail key={proposalId} proposalId={proposalId} />;
}
