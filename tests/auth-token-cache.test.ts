import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";

const mocks = vi.hoisted(() => ({ cookie: "", headers: vi.fn(), io: vi.fn(async () => {}) }));
vi.mock("next/headers.js", () => ({
  headers: async () => {
    mocks.headers();
    return new Headers({ cookie: mocks.cookie });
  },
}));
vi.mock("next/cache", () => ({ io: mocks.io }));

const whoami = makeFunctionReference<"query">("test:whoami");

function jwt(expiresInSeconds: number) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none" })}.${encode({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds })}.signature`;
}

describe("server token cache", () => {
  const fetchMock = vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>();
  let rejected: string | null = null;
  let tokenRequests = 0;

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://test.convex.cloud");
    vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", "https://test.convex.site");
    vi.resetModules();
    rejected = null;
    tokenRequests = 0;
    fetchMock.mockImplementation(async (url, init) => {
      if (String(url instanceof Request ? url.url : url).includes("/api/auth/convex/token")) {
        tokenRequests++;
        return Response.json({ token: "fresh" });
      }
      const sent = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "") ?? null;
      if (sent !== null && sent === rejected) return new Response("Could not verify OIDC token claim", { status: 401 });
      return Response.json({ status: "success", value: sent, logLines: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function query() {
    const { fetchAuthQuery } = await import("@/lib/auth-server");
    return fetchAuthQuery(whoami, {});
  }

  it.each(["better-auth.convex_jwt", "__Secure-better-auth.convex_jwt"])("uses the token in %s", async (name) => {
    const token = jwt(600);
    mocks.cookie = `${name}=${token}`;
    expect(await query()).toBe(token);
    expect(tokenRequests).toBe(0);
  });

  it.each([
    ["missing", () => ""],
    ["expired", () => `better-auth.convex_jwt=${jwt(-5)}`],
    ["about to expire", () => `better-auth.convex_jwt=${jwt(30)}`],
    ["malformed", () => "better-auth.convex_jwt=nonsense"],
  ])("requests a token when the cookie is %s", async (_, cookie) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.cookie = cookie();
    expect(await query()).toBe("fresh");
    expect(tokenRequests).toBe(1);
  });

  it("replaces a cached token that Convex rejects", async () => {
    rejected = jwt(600);
    mocks.cookie = `better-auth.convex_jwt=${rejected}`;
    expect(await query()).toBe("fresh");
    expect(tokenRequests).toBe(1);
  });

  // io() never resolves while Next.js prerenders, where reading the clock is an error.
  it("does not read the token while prerendering", async () => {
    mocks.cookie = `better-auth.convex_jwt=${jwt(600)}`;
    mocks.headers.mockClear();
    mocks.io.mockImplementation(() => new Promise(() => {}));
    const auth = await import("@/lib/auth-server");
    void auth.getToken();
    void auth.isAuthenticated();
    void auth.fetchAuthQuery(whoami, {});
    void auth.preloadAuthQuery(whoami, {});
    await new Promise((resolve) => setTimeout(resolve, 20));
    mocks.io.mockImplementation(async () => {});
    expect(mocks.headers).not.toHaveBeenCalled();
  });
});
