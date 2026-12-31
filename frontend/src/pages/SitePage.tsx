import { faPlus, faTrash } from "@fortawesome/free-solid-svg-icons";
import { useRef, useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Checkbox } from "../components/catalyst/checkbox";
import { Input } from "../components/catalyst/input";
import { Icon, IconButton, Loaded, PageHeader, Panel, RowButton } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import { getRedirects, putRedirects } from "../lib/api";
import { fromMappings, isBlank, Redirect, redirectProblems, toMappings } from "../lib/redirects";

const columns = "grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_3rem_2.5rem] items-start gap-3";
const blank: Redirect = { from: "", to: "", temporary: false };

function RedirectsForm({ saved }: { saved: string }) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const nextId = useRef(0);
  const withId = (redirect: Redirect) => ({ ...redirect, id: nextId.current++ });
  const [rows, setRows] = useState(() => {
    const held = fromMappings(saved);
    return (held.length > 0 ? held : [blank]).map(withId);
  });
  // Problems are pointed out once saving has been tried, not while a row is first typed.
  const [tried, setTried] = useState(false);
  const problems = tried ? redirectProblems(rows) : [];

  const change = (id: number, changes: Partial<Redirect>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...changes } : row)));

  return (
    <form
      noValidate
      onSubmit={(submitted) => {
        submitted.preventDefault();
        setTried(true);
        if (redirectProblems(rows).some(({ from, to }) => from || to)) {
          return;
        }
        void run(async () => {
          const { count } = await putRedirects({ ...api, mappings: toMappings(rows) });
          setRows((current) => {
            const filled = current.filter((row) => !isBlank(row));
            return filled.length > 0 ? filled : [withId(blank)];
          });
          setTried(false);
          return `Redirects saved: ${count}`;
        });
      }}
    >
      <div aria-hidden="true" className={`${columns} text-sm font-medium`}>
        <span>From</span>
        <span>To</span>
        <span className="text-center">Temp</span>
      </div>
      <ul className="mt-2 space-y-3">
        {rows.map((row, index) => {
          const number = index + 1;
          const problem = problems[index] ?? {};
          const error = `redirect-${row.id}-error`;
          const field = (key: "from" | "to", name: string, placeholder: string) => (
            <div>
              <Input
                aria-label={`${name}, row ${number}`}
                aria-describedby={problem[key] ? `${error}-${key}` : undefined}
                invalid={Boolean(problem[key])}
                placeholder={placeholder}
                spellCheck={false}
                autoCapitalize="none"
                value={row[key]}
                onChange={(e) => change(row.id, { [key]: e.target.value })}
              />
              {problem[key] ? (
                <p id={`${error}-${key}`} className="mt-1 text-sm text-red-600">
                  {problem[key]}
                </p>
              ) : null}
            </div>
          );

          return (
            <li key={row.id} className={columns}>
              {field("from", "From", "/apply")}
              {field("to", "To", "https://…")}
              <div className="flex h-9 items-center justify-center">
                <Checkbox
                  aria-label={`Temporary, row ${number}`}
                  checked={row.temporary}
                  onChange={(temporary) => change(row.id, { temporary })}
                />
              </div>
              <IconButton
                aria-label={`Delete row ${number}`}
                onClick={() => setRows((current) => current.filter(({ id }) => id !== row.id))}
              >
                <Icon icon={faTrash} />
              </IconButton>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <RowButton onClick={() => setRows((current) => [...current, withId(blank)])}>
          <Icon icon={faPlus} />
          Add Redirect
        </RowButton>
        <Button type="submit" disabled={busy}>
          Save Redirects
        </Button>
      </div>
    </form>
  );
}

export default function SitePage() {
  const { api } = useSignedIn();
  const resource = useResource(() => getRedirects(api));

  return (
    <>
      <PageHeader title="Website" />
      <Panel
        title="Redirects"
        description="Old or short addresses on the website that lead somewhere else. Temp makes it a temporary (302) redirect. Changes apply when saved."
      >
        <Loaded resource={resource}>{({ mappings }) => <RedirectsForm saved={mappings} />}</Loaded>
      </Panel>
    </>
  );
}
