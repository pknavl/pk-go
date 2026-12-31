import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { parseRedirects, storeEntries } from "../src/features/domain/redirects";
import { createRedirectPublisher } from "../src/features/redirects/publisher";

const edgeSource = await readFile(
  new URL("../../../infra/terraform/main/redirects.js", import.meta.url),
  "utf8"
);

/** The CloudFront Function itself, over a store holding what the app would publish. */
function edge(mappings: string) {
  const { rules, errors } = parseRedirects(mappings);
  expect(errors).toEqual([]);
  const entries = storeEntries(rules);
  const cf = {
    kvs: () => ({
      get: async (key: string) => {
        const value = entries.get(key);
        if (value === undefined) {
          throw new Error("KeyNotFound");
        }
        return value;
      }
    })
  };
  const handler = new Function("cf", `${edgeSource.replace(/^import .*$/m, "")}\nreturn handler;`)(
    cf
  );
  return async (uri: string) => {
    const result = await handler({ request: { uri } });
    return result.statusCode
      ? `${result.statusCode} ${result.headers.location.value}`
      : "not redirected";
  };
}

describe("redirects", () => {
  it("answers as SquareSpace's URL mappings do", async () => {
    const visit = edge(
      [
        "# tickets and forms",
        "/apply -> https://forms.example.org/present 301",
        "/sponsors-2 -> /sponsors 302",
        "/old/ -> / 301"
      ].join("\n")
    );

    await expect(visit("/apply")).resolves.toBe("301 https://forms.example.org/present");
    await expect(visit("/apply/")).resolves.toBe("301 https://forms.example.org/present");
    await expect(visit("/sponsors-2")).resolves.toBe("302 /sponsors");
    await expect(visit("/old")).resolves.toBe("301 /");
    await expect(visit("/Apply")).resolves.toBe("not redirected");
    await expect(visit("/apply/more")).resolves.toBe("not redirected");
  });

  it("leaves the website's own pages alone", async () => {
    const visit = edge("/slides -> https://example.org/slides 301");

    for (const page of ["/", "/about", "/events", "/index.html", "/logo.svg"]) {
      await expect(visit(page)).resolves.toBe("not redirected");
    }
  });

  it.each([
    "/apply https://example.org 301",
    "/apply -> https://example.org",
    "/ -> /about 301",
    "/about -> https://example.org 301",
    "/a?b -> /about 301",
    "/apply -> example.org 301",
    "/apply -> //example.org 301",
    "/apply -> /apply/ 301",
    "/blog/[name] -> /events 301",
    "/apply -> https:// 301",
    "/apply -> mailto:nobody 301"
  ])("refuses %s", (line) => {
    expect(parseRedirects(`\n${line}`).errors).toEqual([expect.stringMatching(/^Line 2: /)]);
  });

  it("refuses an address listed twice", () => {
    const { errors } = parseRedirects("/a -> /about 301\n/a/ -> /sponsors 302");

    expect(errors).toEqual(["Line 2: /a is listed twice"]);
  });

  it("changes only what differs in the store", async () => {
    const sent: Array<{ name: string; input: Record<string, unknown> }> = [];
    const client = {
      send: vi.fn(async (command: { constructor: { name: string }; input: never }) => {
        sent.push({ name: command.constructor.name, input: command.input });
        if (command.constructor.name === "ListKeysCommand") {
          return {
            Items: [
              { Key: "/same", Value: "1 301 /a" },
              { Key: "/gone", Value: "2 301 /b" }
            ]
          };
        }
        return { ETag: "etag" };
      })
    };

    await createRedirectPublisher(
      "arn",
      client as never
    )(
      new Map([
        ["/same", "1 301 /a"],
        ["/new", "2 301 /c"]
      ])
    );

    expect(sent.at(-1)).toEqual({
      name: "UpdateKeysCommand",
      input: {
        KvsARN: "arn",
        IfMatch: "etag",
        Puts: [{ Key: "/new", Value: "2 301 /c" }],
        Deletes: [{ Key: "/gone" }]
      }
    });
  });
});
