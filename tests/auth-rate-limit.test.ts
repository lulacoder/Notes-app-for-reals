import { afterEach, expect, it, vi } from "vitest";
import { components } from "../convex/_generated/api";
import { setup } from "./convex";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("enforces independent persistent limits on each auth form and reports when a retry is allowed", async () => {
  vi.stubEnv("SITE_URL", "http://localhost:3000");
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-better-auth-secret-at-least-32-characters");
  vi.stubEnv("AUTH_PROXY_SECRET", "test-only-proxy-key");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", "https://test.convex.site");
  const { POST } = await import("../app/api/auth/[...all]/route");
  const t = setup();

  // Run the installed Next.js auth proxy against the real Convex HTTP router.
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => t.fetch(new URL(url).pathname, init));
  function attempt(path: string, ip = "192.0.2.1", body: Record<string, string> = {}) {
    const request = new Request(`http://localhost:3000/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-vercel-forwarded-for": ip },
      body: JSON.stringify(body),
    });
    // Next.js wraps route handler requests in a Proxy, which new Request() cannot copy.
    return POST(
      new Proxy(request, {
        get(target, prop) {
          const value = Reflect.get(target, prop, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      }),
    );
  }
  for (const path of ["sign-in/email", "sign-up/email", "sign-in/social"]) {
    for (let i = 0; i < 3; i++) expect((await attempt(path)).status).toBe(400);
    const blocked = await attempt(path);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("x-retry-after"))).toBeGreaterThan(0);
    expect((await attempt(path, "192.0.2.2")).status).toBe(400);
  }
  const stored = await t.query(components.betterAuth.adapter.findOne, {
    model: "rateLimit",
    where: [{ field: "key", value: "192.0.2.1|/sign-in/email" }],
  });
  expect(stored).toMatchObject({ count: 3 });

  // Direct callers without the proxy credential use a separate shared quota.
  for (let i = 1; i <= 4; i++) {
    const response = await t.fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-noteworthy-client-ip": `192.0.2.${i}` },
      body: "{}",
    });
    expect(response.status).toBe(i === 4 ? 429 : 400);
  }
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11_000);
  const credentials = { email: "writer@example.com", password: "example-password-123" };
  const created = await attempt("sign-up/email", "192.0.2.1", { ...credentials, name: "Writer" });
  expect(created.status).toBe(200);
  const signedIn = await attempt("sign-in/email", "192.0.2.1", credentials);
  expect(signedIn.status).toBe(200);
  expect(signedIn.headers.get("set-cookie")).toBeTruthy();
});
