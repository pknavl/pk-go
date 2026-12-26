import { faHandshake } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { Badge } from "../components/catalyst/badge";
import { Button } from "../components/catalyst/button";
import { Checkbox, CheckboxField } from "../components/catalyst/checkbox";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Select } from "../components/catalyst/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/catalyst/table";
import { Text } from "../components/catalyst/text";
import { Textarea } from "../components/catalyst/textarea";
import { EmptyState, Loaded, PageHeader, Panel } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import {
  createSponsor,
  deleteSponsor,
  listSitePages,
  listSponsors,
  patchSponsor,
  putSitePage,
  SitePageRecord
} from "../lib/api";
import { label } from "../lib/format";

const pageIds = ["what-is-pechakucha", "be-a-presenter", "attend", "organizers", "sponsors"];
const pageName = (id: string) => label(id.replaceAll("-", "_"));
const emptySponsor = { name: "", tier: "", url: "", logoUrl: "", blurb: "" };

function Sponsors() {
  const { api } = useSignedIn();
  const resource = useResource(() => listSponsors(api));
  const { busy, run } = useAction();
  const [form, setForm] = useState(emptySponsor);

  const change = (action: () => Promise<string>) =>
    run(async () => {
      const message = await action();
      await resource.reload();
      return message;
    });

  const text = (key: keyof typeof emptySponsor, name: string) => (
    <Field>
      <Label>{name}</Label>
      <Input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </Field>
  );

  return (
    <Panel title="Sponsors">
      <form
        onSubmit={(submitted) => {
          submitted.preventDefault();
          void change(async () => {
            await createSponsor({
              ...api,
              body: {
                name: form.name,
                tier: form.tier || undefined,
                url: form.url || undefined,
                logoUrl: form.logoUrl || undefined,
                blurb: form.blurb || undefined
              }
            });
            setForm(emptySponsor);
            return "Sponsor added";
          });
        }}
      >
        <FieldGroup>
          <div className="grid gap-6 sm:grid-cols-2">
            {text("name", "Sponsor Name")}
            {text("tier", "Tier")}
            {text("url", "Website URL")}
            {text("logoUrl", "Logo URL")}
          </div>
          <Field>
            <Label>Blurb</Label>
            <Textarea
              value={form.blurb}
              onChange={(e) => setForm({ ...form, blurb: e.target.value })}
            />
          </Field>
          <Button type="submit" disabled={busy || !form.name}>
            Add Sponsor
          </Button>
        </FieldGroup>
      </form>

      <div className="mt-8">
        <Loaded resource={resource}>
          {({ sponsors }) =>
            sponsors.length === 0 ? (
              <EmptyState icon={faHandshake}>No sponsors yet.</EmptyState>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>Name</TableHeader>
                    <TableHeader>Tier</TableHeader>
                    <TableHeader>Active</TableHeader>
                    <TableHeader>
                      <span className="sr-only">Actions</span>
                    </TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sponsors.map((sponsor) => (
                    <TableRow key={sponsor.sponsorId}>
                      <TableCell className="font-medium">{sponsor.name}</TableCell>
                      <TableCell>{sponsor.tier ?? "—"}</TableCell>
                      <TableCell>
                        <Badge color={sponsor.active ? "green" : "zinc"}>
                          {sponsor.active ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          plain
                          disabled={busy}
                          onClick={() =>
                            void change(async () => {
                              await patchSponsor({
                                ...api,
                                sponsorId: sponsor.sponsorId,
                                body: { active: !sponsor.active }
                              });
                              return `Sponsor ${sponsor.active ? "deactivated" : "activated"}: ${sponsor.name}`;
                            })
                          }
                        >
                          {sponsor.active ? "Deactivate" : "Activate"}
                        </Button>
                        <Button
                          plain
                          disabled={busy}
                          onClick={() =>
                            void change(async () => {
                              await deleteSponsor({ ...api, sponsorId: sponsor.sponsorId });
                              return `Sponsor removed: ${sponsor.name}`;
                            })
                          }
                        >
                          Remove
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </Loaded>
      </div>
    </Panel>
  );
}

function PageForm({
  pageId,
  existing,
  onSaved
}: {
  pageId: string;
  existing?: SitePageRecord;
  onSaved: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const [form, setForm] = useState({
    title: existing?.title ?? "",
    bodyHtml: existing?.bodyHtml ?? "",
    heroImageUrl: existing?.heroImageUrl ?? "",
    published: existing?.published ?? false
  });

  return (
    <form
      onSubmit={(submitted) => {
        submitted.preventDefault();
        void run(async () => {
          await putSitePage({
            ...api,
            pageId,
            body: {
              title: form.title || undefined,
              bodyHtml: form.bodyHtml,
              heroImageUrl: form.heroImageUrl || undefined,
              published: form.published
            }
          });
          await onSaved();
          return `Site page saved: ${pageName(pageId)}`;
        });
      }}
    >
      <FieldGroup>
        <Field>
          <Label>Page Title</Label>
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field>
          <Label>Body HTML</Label>
          <Textarea
            rows={8}
            value={form.bodyHtml}
            onChange={(e) => setForm({ ...form, bodyHtml: e.target.value })}
          />
        </Field>
        <Field>
          <Label>Hero Image URL</Label>
          <Input
            value={form.heroImageUrl}
            onChange={(e) => setForm({ ...form, heroImageUrl: e.target.value })}
          />
        </Field>
        <CheckboxField>
          <Checkbox
            checked={form.published}
            onChange={(published) => setForm({ ...form, published })}
          />
          <Label>Published</Label>
        </CheckboxField>
        <Button type="submit" disabled={busy}>
          Save Page
        </Button>
      </FieldGroup>
    </form>
  );
}

function Pages() {
  const { api } = useSignedIn();
  const resource = useResource(() => listSitePages(api));
  const [pageId, setPageId] = useState(pageIds[0]!);

  return (
    <Panel title="Site pages">
      <Loaded resource={resource}>
        {({ pages }) => (
          <div className="space-y-8">
            <Field>
              <Label>Page</Label>
              <Select value={pageId} onChange={(e) => setPageId(e.target.value)}>
                {pageIds.map((id) => (
                  <option key={id} value={id}>
                    {pageName(id)}
                  </option>
                ))}
              </Select>
            </Field>
            {/* Keyed so that choosing a page starts from what is saved for it. */}
            <PageForm
              key={pageId}
              pageId={pageId}
              existing={pages.find((page) => page.pageId === pageId)}
              onSaved={resource.reload}
            />
            <Text>
              Saved pages:{" "}
              {pages.length > 0
                ? pages
                    .map((p) => `${pageName(p.pageId)}${p.published ? "" : " (draft)"}`)
                    .join(", ")
                : "none yet"}
            </Text>
          </div>
        )}
      </Loaded>
    </Panel>
  );
}

export default function SitePage() {
  return (
    <>
      <PageHeader
        title="Public Site"
        description="Sponsors and pages shown on the public website."
      />
      <div className="space-y-6">
        <Sponsors />
        <Pages />
      </div>
    </>
  );
}
