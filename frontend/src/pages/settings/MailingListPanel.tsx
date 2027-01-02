import { useLocation } from "react-router";
import { useAuth, useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../../components/catalyst/checkbox";
import { Label } from "../../components/catalyst/fieldset";
import { DraftNotice } from "../../components/DraftNotice";
import { Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useDraft } from "../../hooks/useDraft";
import { patchMe } from "../../lib/api";

export function MailingListPanel() {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const saved = me.user.mailingListPreferences;
  // The task asking a presenter to choose is answered by saving, even with nothing changed.
  const asked = useLocation().hash === "#mailing-lists" && me.hasPresented;
  const draft = useDraft("mailing-lists", {
    general: saved?.general === true,
    presenterAlumni: saved?.presenterAlumni === true
  });
  const { general, presenterAlumni } = draft.values;
  const changed =
    general !== (saved?.general === true) ||
    (me.hasPresented && presenterAlumni !== (saved?.presenterAlumni === true));

  return (
    <Panel title="Mailing lists">
      <CheckboxGroup>
        <CheckboxField>
          <Checkbox checked={general} onChange={(value) => draft.set({ general: value })} />
          <Label>PechaKucha Night Asheville newsletters</Label>
        </CheckboxField>
        {me.hasPresented ? (
          <CheckboxField>
            <Checkbox
              checked={presenterAlumni}
              onChange={(value) => draft.set({ presenterAlumni: value })}
            />
            <Label>Presenter alumni list</Label>
          </CheckboxField>
        ) : null}
      </CheckboxGroup>
      {saved?.lastError ? (
        <p className="mt-4 text-sm text-red-600">
          Your choice is saved, but the mailing list wasn't updated. Save again to retry.
        </p>
      ) : null}
      <div className="mt-4">
        <DraftNotice draft={draft} discard />
      </div>
      <Button
        className="mt-6"
        disabled={busy || !(changed || asked || saved?.lastError)}
        onClick={() =>
          void run(async () => {
            await patchMe({
              ...api,
              body: {
                mailingListPreferences: {
                  general,
                  ...(me.hasPresented ? { presenterAlumni } : {})
                }
              }
            });
            await refreshMe();
            draft.discard();
            return "Subscriptions saved";
          })
        }
      >
        Save subscriptions
      </Button>
    </Panel>
  );
}
