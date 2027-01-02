import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppRepository } from "../src/features/data/repository";
import { RECENT_WRITES_HEADER, trackingWrites } from "../src/features/data/recent-writes";
import type { Grant, VenueRecord } from "../src/features/domain/types";

type Item = Record<string, any>;

/** A table whose indexes show only what there was when `freeze` was last called. */
function laggingTable() {
  const live = new Map<string, Item>();
  let indexed: Item[] = [];
  const id = ({ PK, SK }: Item) => `${PK}|${SK}`;
  const remove = (key: Item) => {
    const old = live.get(id(key));
    live.delete(id(key));
    return old;
  };

  function send(name: string, input: any): unknown {
    switch (name) {
      case "PutCommand":
        live.set(id(input.Item), input.Item);
        return {};
      case "DeleteCommand":
        return { Attributes: remove(input.Key) };
      case "GetCommand":
        return { Item: live.get(id(input.Key)) };
      case "BatchGetCommand": {
        const [table, { Keys }] = Object.entries<any>(input.RequestItems)[0]!;
        return { Responses: { [table]: Keys.flatMap((key: Item) => live.get(id(key)) ?? []) } };
      }
      case "TransactWriteCommand":
        for (const { Put, Delete } of input.TransactItems) {
          if (Put) live.set(id(Put.Item), Put.Item);
          if (Delete) remove(Delete.Key);
        }
        return {};
      default: {
        const values = input.ExpressionAttributeValues;
        const items = input.IndexName ? indexed : [...live.values()];
        return {
          Items: items.filter((item) =>
            input.IndexName === "ByPerson"
              ? item.PersonPK === values[":person"]
              : input.IndexName
                ? item.TypePK === values[":type"]
                : item.PK === values[":pk"] && String(item.SK).startsWith(values[":sk"] ?? "")
          )
        };
      }
    }
  }

  return {
    send: async (command: object) => send(command.constructor.name, (command as any).input),
    freeze: () => (indexed = [...live.values()])
  };
}

const venue = (venueId: string, name: string): VenueRecord =>
  ({ venueId, name, createdAt: "2026-01-01", updatedAt: "2026-01-01" }) as VenueRecord;

describe("lists while the indexes are behind", () => {
  let repository: AppRepository;
  let table: ReturnType<typeof laggingTable>;
  /** What one browser has been told it wrote. */
  let header: string | undefined;

  beforeAll(async () => {
    vi.stubEnv("APP_TABLE_NAME", "app");
    vi.stubEnv("AUDIT_TABLE_NAME", "audit");
    repository = (await import("../src/features/data/repository")).appRepository;
  });

  beforeEach(() => {
    table = laggingTable();
    header = undefined;
    vi.spyOn(DynamoDBDocumentClient.prototype, "send").mockImplementation(table.send as never);
  });

  afterEach(() => vi.restoreAllMocks());

  async function request<T>(run: () => Promise<T>) {
    const { result, written } = await trackingWrites(header, run);
    header = [header, written].filter(Boolean).join() || undefined;
    return result;
  }

  const venueNames = async () =>
    (await request(() => repository.listVenues())).map((entry) => entry.name);

  it("shows what was just made, changed and deleted", async () => {
    await repository.saveVenue(venue("v1", "Old Hall"));
    await repository.saveVenue(venue("v2", "Cellar"));
    table.freeze();

    await request(() => repository.saveVenue(venue("v3", "Attic")));
    expect(await venueNames()).toEqual(["Attic", "Cellar", "Old Hall"]);

    await request(() => repository.saveVenue(venue("v1", "New Hall")));
    expect(await venueNames()).toEqual(["Attic", "Cellar", "New Hall"]);

    await request(() => repository.deleteVenue("v2"));
    expect(await venueNames()).toEqual(["Attic", "New Hall"]);

    // Someone who wrote none of it waits for the index.
    expect((await repository.listVenues()).map((entry) => entry.name)).toEqual([
      "Cellar",
      "Old Hall"
    ]);
  });

  it("shows the record as it is now, never as the browser last saw it", async () => {
    await request(() => repository.saveVenue(venue("v1", "Mine")));
    table.freeze();
    // Somebody else changes it, then removes it.
    await repository.saveVenue(venue("v1", "Theirs"));
    expect(await venueNames()).toEqual(["Theirs"]);
    await repository.deleteVenue("v1");
    expect(await venueNames()).toEqual([]);
  });

  it("covers every record a request writes, in the list it belongs to", async () => {
    const grant: Grant = {
      grantId: "org:organizer",
      userId: "u1",
      kind: "org",
      role: "organizer",
      grantedAt: "2026-01-01",
      grantedBy: "system"
    };
    await request(async () => {
      await repository.saveGrant(grant);
      await repository.saveVenue(venue("v1", "Hall"));
    });

    expect(await request(() => repository.listAllGrants())).toMatchObject([{ userId: "u1" }]);
    expect(await venueNames()).toEqual(["Hall"]);
    await request(() => repository.deleteGrant("u1", "org:organizer"));
    expect(await request(() => repository.listAllGrants())).toEqual([]);
  });

  it("does the same for what a person is part of", async () => {
    const presenting = async () =>
      (await request(() => repository.listPresentationsForUser("u1"))).map(
        (entry) => entry.eventId
      );
    table.freeze();

    await request(() =>
      repository.savePresenterOnEvent({ eventId: "e1", userId: "u1" } as never, "2026-07-01")
    );
    expect(await presenting()).toEqual(["e1"]);
    table.freeze();
    await request(() => repository.deletePresenterOnEvent("e1", "u1"));
    expect(await presenting()).toEqual([]);
  });

  it("takes only a bounded, well-formed list from the browser", async () => {
    header = `nonsense,a|b|c,${"VENUE#x|META,".repeat(500)}`;
    await expect(venueNames()).resolves.toEqual([]);
  });

  it("is let through by the API's cross-origin rules", () => {
    const config = readFileSync(new URL("../serverless.yml", import.meta.url), "utf8");
    const named = config.match(new RegExp(`- ${RECENT_WRITES_HEADER}\\n`, "gi"));
    // Both ways: sent by the browser, and readable in the response.
    expect(named).toHaveLength(2);
  });
});
