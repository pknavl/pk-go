import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Text } from "../../components/catalyst/text";
import { FormDialog, Loaded, Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { getProposalIntake, ProposalIntake, setProposalIntake } from "../../lib/api";
import { formatDateTime } from "../../lib/dates";

function closedBecause({ reason, changedAt, changedByName }: ProposalIntake): string {
  const when = formatDateTime(changedAt);
  if (reason === "organizer") {
    return `Closed by ${changedByName ?? "an organizer"} on ${when}.`;
  }

  const period = reason === "daily_limit" ? "daily" : "hourly";
  return `Closed automatically on ${when}, after submissions passed the ${period} limit.`;
}

/** Whether the website's proposal form is taking anything, and the switch for it. */
export function WebsiteForm() {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  const resource = useResource(() => getProposalIntake(api), "", { live: ["proposals"] });

  const change = (open: boolean) =>
    run(async () => {
      await setProposalIntake({ ...api, open });
      setConfirming(false);
      await resource.reload();
      return open ? "Submissions reopened" : "Submissions closed";
    });

  return (
    <div className="mb-8">
      <Loaded resource={resource}>
        {({ intake }) => (
          <Panel
            title="Website form"
            actions={
              <>
                <Button
                  outline
                  href="/audit?entityType=ProposalIntake&entityId=website"
                  aria-label="Audit log of the website form"
                >
                  View audit log
                </Button>
                {intake.open ? (
                  <Button outline disabled={busy} onClick={() => setConfirming(true)}>
                    Close submissions
                  </Button>
                ) : (
                  <Button disabled={busy} onClick={() => void change(true)}>
                    Reopen submissions
                  </Button>
                )}
              </>
            }
          >
            <Text>{intake.open ? "Accepting proposals." : closedBecause(intake)}</Text>
          </Panel>
        )}
      </Loaded>
      <FormDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Close submissions?"
        submitLabel="Close"
        busy={busy}
        onSubmit={() => void change(false)}
      >
        <Text>
          The website will stop showing the proposal form, and ask people to email instead, until an
          organizer reopens it.
        </Text>
      </FormDialog>
    </div>
  );
}
