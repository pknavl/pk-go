import { describe, expect, it } from "vitest";
import { availableEventId, volumeSlug } from "../src/features/domain/event-ids";
import { splitDisplayName } from "../src/features/domain/person-names";
import { otherPhotos } from "../src/features/domain/person-photos";
import { richText, sanitizeRichText } from "../src/features/domain/rich-text";
import type { PresenterOnEvent, User } from "../src/features/domain/types";

describe("names", () => {
  it.each([
    ["Mary Smith", "Mary", "Smith"],
    ["Ronan McDonald", "Ronan", "McDonald"],
    ["Élise Smith-Jones", "Élise", "Smith-Jones"]
  ])("splits %s", (name, firstName, lastName) => {
    expect(splitDisplayName(name)).toEqual({ firstName, lastName });
  });

  it.each([
    "Cher",
    "Jane & Joe",
    "Jane and Joe",
    "Dr Smith",
    "Sam Jr",
    "DJ Shadow",
    "J. Smith",
    "JANE DOE",
    "jane doe",
    "map_maker 99",
    "Mary Jane Watson",
    "River Collective",
    "Unnamed User"
  ])("leaves %s whole", (name) => {
    expect(splitDisplayName(name)).toBeUndefined();
  });
});

describe("event IDs", () => {
  it("is the web address, numbered where that is taken or means something else", async () => {
    const taken = new Set(["v36", "v36-2"]);
    const find = async (id: string) => taken.has(id);
    expect(volumeSlug(3)).toBe("v03");
    await expect(availableEventId("v37", find)).resolves.toBe("v37");
    await expect(availableEventId("V36", find)).resolves.toBe("v36-3");
    await expect(availableEventId("general", find)).resolves.toBe("general-2");
    await expect(availableEventId("A night / out!", find)).resolves.toBe("a-night-out");
    await expect(availableEventId("***", find)).resolves.toBe("event");
  });
});

describe("formatted text", () => {
  it("keeps the editor's tags and nothing else", () => {
    expect(
      sanitizeRichText(
        '<p onclick="x()"><b>Hi</b><img src=x onerror=alert(1)><script>alert(1)</script> ' +
          '<a href="javascript:alert(1)">no</a> <a data-x="href=javascript:1" href="https://a.example/?a=1&b=2">yes</a></p><ul><li>open'
      )
    ).toBe(
      '<p><strong>Hi</strong> no <a href="https://a.example/?a=1&amp;b=2" target="_blank" rel="noreferrer noopener">yes</a></p><ul><li>open</li></ul>'
    );
  });

  it("turns older plain text into paragraphs", () => {
    expect(richText("One <two> & three\nfour\n\nfive")).toBe(
      "<p>One &lt;two&gt; &amp; three<br>four</p><p>five</p>"
    );
    expect(richText("<p></p>")).toBeUndefined();
  });
});

describe("other photos", () => {
  it("lists earlier and event photos once each, leaving out the current one", () => {
    const at = (path: string) => `https://files.example.org/${path}`;
    const user = {
      photoUrl: at("profile/1700000000000-aaaaaaaa.jpg"),
      photoOriginalUrl: at("profile/1700000000001-bbbbbbbb-original.jpg"),
      photoHistory: [{ photoUrl: at("profile/import-0123456789ab-me-original") }]
    } as User;
    const record = (createdAt: string, headshotUrl?: string) =>
      ({ createdAt, headshotUrl }) as PresenterOnEvent;

    expect(
      otherPhotos(user, [
        record("2020", at("v01/headshot/image-asset")),
        record("2021", at("v02/headshot/image-asset")),
        record("2022", at("v03/headshot/import-0123456789ab-me")),
        record("2023", at("v04/headshot/1700000000000-aaaaaaaa.jpg")),
        record("2024")
      ])
    ).toEqual([
      at("profile/import-0123456789ab-me-original"),
      at("v02/headshot/image-asset"),
      at("v01/headshot/image-asset")
    ]);
  });
});
