import { useState } from "react";
import { useLocation } from "react-router";
import { useAuth, useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../../components/catalyst/checkbox";
import { Label } from "../../components/catalyst/fieldset";
import { Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { patchMe } from "../../lib/api";

export function MailingListPanel() {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const saved = me.user.mailingListPreferences;
  // The task asking a presenter to choose is answered by saving, even with nothing changed.
  const asked = useLocation().hash === "#mailing-lists" && me.hasPresented;
  const [general, setGeneral] = useState(saved?.general === true);
  const [presenterAlumni, setPresenterAlumni] = useState(saved?.presenterAlumni === true);
  const changed =
    general !== (saved?.general === true) ||
    (me.hasPresented && presenterAlumni !== (saved?.presenterAlumni === true));

  return (
    <Panel title="Mailing lists">
      <CheckboxGroup>
        <CheckboxField>
          <Checkbox checked={general} onChange={setGeneral} />
          <Label>PechaKucha Night Asheville newsletters</Label>
        </CheckboxField>
        {me.hasPresented ? (
          <CheckboxField>
            <Checkbox checked={presenterAlumni} onChange={setPresenterAlumni} />
            <Label>Presenter alumni list</Label>
          </CheckboxField>
        ) : null}
      </CheckboxGroup>
      {saved?.lastError ? (
        <p className="mt-4 text-sm text-red-600">
          Your choice is saved, but the mailing list wasn't updated. Save again to retry.
        </p>
      ) : null}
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
            return "Subscriptions saved";
          })
        }
      >
        Save subscriptions
      </Button>
    </Panel>
  );
}
