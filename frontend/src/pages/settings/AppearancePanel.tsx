import { faCheck } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import * as Headless from "@headlessui/react";
import { useAuth, useSignedIn } from "../../auth/AuthContext";
import { Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { patchMe } from "../../lib/api";
import {
  accents,
  Appearance,
  defaultAccent,
  saveAppearance,
  Theme,
  useScheme
} from "../../lib/appearance";
import { TimeFormat } from "../../lib/dates";

const themes: { id: Theme; name: string }[] = [
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
  { id: "system", name: "System" }
];

const timeFormats: { id: TimeFormat; name: string }[] = [
  { id: "12h", name: "12-hour (6:00 PM)" },
  { id: "24h", name: "24-hour (18:00)" }
];

const choiceClass =
  "cursor-default rounded-lg border border-zinc-950/10 px-3 py-1.5 text-sm font-medium data-checked:border-accent data-checked:bg-accent/10 data-checked:text-accent data-focus:outline-2 data-focus:outline-offset-2 data-focus:outline-accent dark:border-white/15";

export function AppearancePanel() {
  const { me, api } = useSignedIn();
  const { refreshMe } = useAuth();
  const { busy, run } = useAction();
  const scheme = useScheme();
  const saved = me.user.appearance;
  const theme = saved?.theme ?? "system";
  const accentColor = saved?.accentColor ?? defaultAccent(me.user.userId);
  const timeFormat = saved?.timeFormat ?? "12h";

  // Shows the choice at once, and puts the old one back if it cannot be saved.
  const choose = (change: Appearance) =>
    void run(async () => {
      const next = { theme, accentColor, timeFormat, ...change };
      saveAppearance(next);
      try {
        await patchMe({ ...api, body: { appearance: next } });
      } catch (error) {
        saveAppearance(saved);
        throw error;
      }
      await refreshMe();
    });

  return (
    <Panel title="Display">
      <Headless.Fieldset disabled={busy} className="space-y-6">
        <Headless.Field>
          <Headless.Label className="text-sm/6 font-medium">Theme</Headless.Label>
          <Headless.RadioGroup
            value={theme}
            onChange={(value: Theme) => choose({ theme: value })}
            className="mt-2 flex flex-wrap gap-2"
          >
            {themes.map((option) => (
              <Headless.Radio key={option.id} value={option.id} className={choiceClass}>
                {option.name}
              </Headless.Radio>
            ))}
          </Headless.RadioGroup>
        </Headless.Field>
        <Headless.Field>
          <Headless.Label className="text-sm/6 font-medium">Time format</Headless.Label>
          <Headless.RadioGroup
            value={timeFormat}
            onChange={(value: TimeFormat) => choose({ timeFormat: value })}
            className="mt-2 flex flex-wrap gap-2"
          >
            {timeFormats.map((option) => (
              <Headless.Radio key={option.id} value={option.id} className={choiceClass}>
                {option.name}
              </Headless.Radio>
            ))}
          </Headless.RadioGroup>
        </Headless.Field>
        <Headless.Field>
          <Headless.Label className="text-sm/6 font-medium">Accent color</Headless.Label>
          <Headless.RadioGroup
            value={accentColor}
            onChange={(value: string) => choose({ accentColor: value })}
            className="mt-2 flex flex-wrap gap-3"
          >
            {accents.map((accent) => (
              <Headless.Radio
                key={accent.id}
                value={accent.id}
                aria-label={accent.name}
                title={accent.name}
                style={{ backgroundColor: accent[scheme] }}
                className="group grid size-8 place-items-center rounded-full text-white data-focus:outline-2 data-focus:outline-offset-2 data-focus:outline-accent dark:text-zinc-950"
              >
                <FontAwesomeIcon icon={faCheck} className="invisible group-data-checked:visible" />
              </Headless.Radio>
            ))}
          </Headless.RadioGroup>
        </Headless.Field>
      </Headless.Fieldset>
    </Panel>
  );
}
