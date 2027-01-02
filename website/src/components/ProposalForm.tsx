import {
  discardDraft,
  editDraft,
  parseDraft,
  rawDraft,
  readDraft,
  keepDraftsFor,
  removeExpiredDrafts,
  subscribeDrafts,
  viewDraft
} from "@pkgo/shared/drafts";
import { FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ProposalAnswers, ProposalError, submitProposal } from "../lib/api";
import { Button } from "./catalyst/button";
import {
  Description,
  ErrorMessage,
  Field,
  FieldGroup,
  Fieldset,
  Label,
  Legend
} from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Textarea } from "./catalyst/textarea";
import { ProposalEmail } from "./ProposalEmail";
import { RadioChoices } from "./RadioChoices";

const heardFromChoices = {
  facebook: "Facebook",
  instagram: "Instagram",
  attended_event: "I attended an event.",
  know_organizer: "I know one of the organizers.",
  other: "Other"
};

const imagesDeadlineChoices = {
  yes: "Yes, I can meet this deadline!",
  unsure:
    "I don't know for sure if I can meet this deadline, but I will let you know what I can do by when."
};

const rehearsalChoices = {
  yes: "Yes, I will attend.",
  need_dates: "I have every intention of attending, but will need dates before I can confirm.",
  might_skip: "I might have to skip this one."
};

const blank: ProposalAnswers = {
  name: "",
  occupation: "",
  company: "",
  email: "",
  phone: "",
  heardFrom: "",
  heardFromOther: "",
  title: "",
  topic: "",
  takeaway: "",
  imagesDeadline: "",
  rehearsals: "",
  leaveBlank: ""
};

/** Where what has been typed is kept until it is sent. The trap for bots is not part of it. */
const DRAFT = "public:proposal";
// It holds contact details, and the computer may well be shared.
keepDraftsFor(1);
const fields = Object.fromEntries(
  Object.entries(blank).filter(([field]) => field !== "leaveBlank")
) as Omit<ProposalAnswers, "leaveBlank">;

type Errors = Partial<Record<keyof ProposalAnswers, string>>;

/** The same rules as the server's, which has the last word. */
function check(answers: ProposalAnswers): Errors {
  const errors: Errors = {};
  const required: [keyof ProposalAnswers, string][] = [
    ["name", "Enter your name."],
    ["email", "Enter your email address."],
    ["phone", "Enter your phone number."],
    ["title", "Give your presentation a title."],
    ["takeaway", "Tell us what the point is."],
    ["imagesDeadline", "Choose one."],
    ["rehearsals", "Choose one."]
  ];
  for (const [field, message] of required) {
    if (!answers[field].trim()) {
      errors[field] = message;
    }
  }

  if (!errors.email && !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(answers.email.trim())) {
    errors.email = "Enter a valid email address.";
  }
  const phone = answers.phone.trim();
  if (!errors.phone && (phone.replace(/\D/g, "").length < 7 || /[^\d\s().+\-/x]/i.test(phone))) {
    errors.phone = "Enter a phone number.";
  }

  return errors;
}

export function ProposalForm() {
  const raw = useSyncExternalStore(subscribeDrafts, () => rawDraft(DRAFT));
  const [leaveBlank, setLeaveBlank] = useState("");
  const answers: ProposalAnswers = {
    ...viewDraft(parseDraft(raw), fields).values,
    leaveBlank
  };
  // Typed before this visit, so there is a way to start over.
  const [restored, setRestored] = useState(() => Boolean(readDraft(DRAFT)));
  useEffect(removeExpiredDrafts, []);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"editing" | "sending" | "sent">("editing");
  const [failure, setFailure] = useState<{ message: string; closed?: boolean }>();
  const form = useRef<HTMLFormElement>(null);
  const thanks = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state === "sent") {
      thanks.current?.focus();
    }
  }, [state]);

  const set = (field: keyof typeof fields) => (value: string) =>
    editDraft(DRAFT, fields, { [field]: value });
  const bound = (field: keyof typeof fields, maxLength: number) => ({
    name: field,
    value: answers[field],
    maxLength,
    invalid: Boolean(errors[field]),
    onChange: (event: { target: { value: string } }) => set(field)(event.target.value)
  });
  const error = (field: keyof ProposalAnswers) =>
    errors[field] ? <ErrorMessage>{errors[field]}</ErrorMessage> : null;

  async function send(event: FormEvent) {
    event.preventDefault();
    const found = check(answers);
    setErrors(found);
    setFailure(undefined);
    const first = Object.keys(found)[0];
    if (first) {
      // Choices have no input to name, so their group is found by its radio.
      const target =
        form.current?.querySelector<HTMLElement>(`input[name="${first}"]:not([type="hidden"])`) ??
        form.current?.querySelector<HTMLElement>(`textarea[name="${first}"]`) ??
        form.current?.querySelector<HTMLElement>(`[data-group="${first}"] [role="radio"]`);
      target?.focus();
      return;
    }

    setState("sending");
    try {
      await submitProposal(answers);
      // Only once it has arrived: a failed or offline send keeps it.
      discardDraft(DRAFT);
      setState("sent");
    } catch (reason) {
      setFailure(reason instanceof ProposalError ? reason : { message: "Something went wrong." });
      setState("editing");
    }
  }

  if (state === "sent") {
    return (
      <div
        ref={thanks}
        tabIndex={-1}
        role="status"
        className="rounded-3xl border border-zinc-950/10 p-6 sm:p-8 dark:border-white/10"
      >
        <h2 className="text-2xl font-bold tracking-tight">Thanks, we have your proposal!</h2>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          One of our organizers will be in touch.
        </p>
      </div>
    );
  }

  return (
    <form ref={form} noValidate onSubmit={(event) => void send(event)} className="space-y-10">
      <FieldGroup>
        <Field>
          <Label>Name</Label>
          <Input {...bound("name", 100)} required autoComplete="name" />
          {error("name")}
        </Field>
        <Field>
          <Label>What do you do?</Label>
          <Input {...bound("occupation", 150)} />
        </Field>
        <Field>
          <Label>Company/Group Name</Label>
          <Input {...bound("company", 150)} autoComplete="organization" />
        </Field>
        <Field>
          <Label>Email</Label>
          <Input {...bound("email", 254)} type="email" required autoComplete="email" />
          {error("email")}
        </Field>
        <Field>
          <Label>Phone</Label>
          <Input {...bound("phone", 40)} type="tel" required autoComplete="tel" />
          {error("phone")}
        </Field>
        <RadioChoices
          legend="How did you hear about us?"
          name="heardFrom"
          value={answers.heardFrom}
          onChange={set("heardFrom")}
          choices={heardFromChoices}
        >
          {answers.heardFrom === "other" ? (
            <Field className="mt-3">
              <Label>Tell us where</Label>
              <Input {...bound("heardFromOther", 200)} />
            </Field>
          ) : null}
        </RadioChoices>
      </FieldGroup>

      <Fieldset>
        <Legend className="text-xl/8! font-bold">Your Proposal</Legend>
        <FieldGroup>
          <Field>
            <Label>Presentation Title</Label>
            <Description>This can be a working title or short summary of your topic.</Description>
            <Input {...bound("title", 150)} required />
            {error("title")}
          </Field>
          <Field>
            <Label>Topic</Label>
            <Description>
              If you want to, you can tell us a little more detail about your presentation topic.
            </Description>
            <Textarea {...bound("topic", 3000)} rows={4} />
          </Field>
          <Field>
            <Label>What’s the point?</Label>
            <Description>
              What will your audience walk away wondering, considering, or knowing?
            </Description>
            <Textarea {...bound("takeaway", 3000)} required rows={4} />
            {error("takeaway")}
          </Field>
          <div data-group="imagesDeadline">
            <RadioChoices
              legend="Next Steps"
              description="After your proposal is accepted, we will ask you to submit your presentation images. Please indicate your willingness to submit the following:"
              name="imagesDeadline"
              value={answers.imagesDeadline}
              onChange={set("imagesDeadline")}
              choices={imagesDeadlineChoices}
              error={errors.imagesDeadline}
            />
          </div>
          <div data-group="rehearsals">
            <RadioChoices
              legend="Rehearsals"
              description="We strongly recommend attending two rehearsals, and require attending at least one prior to the event. Please indicate your intention to attend below."
              name="rehearsals"
              value={answers.rehearsals}
              onChange={set("rehearsals")}
              choices={rehearsalChoices}
              error={errors.rehearsals}
            />
          </div>
        </FieldGroup>
      </Fieldset>

      {/* Out of sight and out of the tab order. A bot that fills in every field fills this. */}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label>
          Leave this empty
          <input
            type="text"
            name="leaveBlank"
            tabIndex={-1}
            autoComplete="off"
            value={answers.leaveBlank}
            onChange={(event) => setLeaveBlank(event.target.value)}
          />
        </label>
      </div>

      {failure ? (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-4 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300"
        >
          {failure.message}{" "}
          {failure.closed
            ? "What you wrote is still here, so you can copy it into an email to us at "
            : "You can also email us at "}
          <ProposalEmail />.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" color="yellow" disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : "Submit proposal"}
        </Button>
        {restored && raw ? (
          <Button
            plain
            onClick={() => {
              discardDraft(DRAFT);
              setRestored(false);
              setErrors({});
            }}
          >
            Clear form
          </Button>
        ) : null}
      </div>
    </form>
  );
}
