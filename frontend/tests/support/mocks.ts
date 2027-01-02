import { vi } from "vitest";

// Import first: these replace the network, Cognito and configuration for component tests.
vi.mock("../../src/lib/amplify", () => ({ configureAmplify: vi.fn() }));
vi.mock("../../src/lib/config", () => ({
  getConfig: () => ({
    appApiUrl: "https://app-api.example.org",
    appWsUrl: "",
    userPoolId: "pool",
    appClientId: "client",
    region: "us-east-2",
    websiteUrl: "https://www.example.org"
  })
}));
vi.mock("../../src/lib/auth", async () => (await import("./authMock")).default);
vi.mock("../../src/lib/api", async () => (await import("./apiMock")).default);
