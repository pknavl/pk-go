import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicHandler } from "../src/handlers/public";

const submit = vi.hoisted(() => vi.fn());
const isOpen = vi.hoisted(() => vi.fn(async () => false));

vi.mock("../src/features/data/repository", () => ({ appRepository: {} }));
vi.mock("../src/features/proposals/service", () => ({
  createProposalService: () => ({ submit, isOpen })
}));

function post(body: string, rawPath = "/public/proposals") {
  return publicHandler({
    rawPath,
    body,
    requestContext: { requestId: "req-1", http: { method: "POST", sourceIp: "203.0.113.5" } }
  } as APIGatewayProxyEventV2);
}

describe("public proposal route", () => {
  beforeEach(() => {
    submit.mockReset().mockResolvedValue(undefined);
  });

  it("takes a proposal and says nothing back about who sent it", async () => {
    const response = await post(JSON.stringify({ name: "Pat" }));

    expect(response).toMatchObject({ statusCode: 201, body: '{"ok":true}' });
    expect(submit).toHaveBeenCalledWith({ name: "Pat" }, { ip: "203.0.113.5", requestId: "req-1" });
  });

  it("refuses what is not JSON or is far too long", async () => {
    expect((await post("{")).statusCode).toBe(400);
    expect((await post(JSON.stringify({ topic: "x".repeat(50_000) }))).statusCode).toBe(400);
    expect(submit).not.toHaveBeenCalled();
  });

  it("keeps internal errors to itself", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    submit.mockRejectedValue(new Error("table pk-go-dev is on fire"));

    const response = await post("{}");

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("pk-go-dev");
  });

  it("says without caching whether the form is open", async () => {
    const response = await publicHandler({
      rawPath: "/public/proposals",
      requestContext: { http: { method: "GET" } }
    } as APIGatewayProxyEventV2);

    expect(response).toMatchObject({
      statusCode: 200,
      headers: { "cache-control": "no-store" },
      body: '{"ok":true,"open":false}'
    });
  });

  it("accepts nothing else that writes", async () => {
    expect((await post("{}", "/public/site")).statusCode).toBe(405);
  });
});
