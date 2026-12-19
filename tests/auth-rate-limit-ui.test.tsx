// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/marketing/NavigationLink", () => ({ NavigationLink: () => null }));
vi.mock("@/lib/offline-notes", () => ({ setOfflineOwner: () => {} }));

const authFetch = vi.fn<typeof fetch>();
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => vi.unstubAllGlobals());

it.each(["login", "register", "google"] as const)("shows the server's retry time for %s", async (method) => {
  authFetch.mockImplementation(async () =>
    Response.json({ message: "Too many requests" }, { status: 429, headers: { "X-Retry-After": "7" } }),
  );
  vi.stubGlobal("fetch", authFetch);
  const { AuthDialog } = await import("@/components/auth/AuthDialog");
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<AuthDialog mode={method === "register" ? "register" : "login"} returnTo="/notes" />),
    );
    const form = container.querySelector("form")!;
    await act(async () => {
      if (method === "google") {
        form.querySelector<HTMLButtonElement>("button")!.click();
      } else {
        if (method === "register") form.querySelector<HTMLInputElement>('[name="name"]')!.value = "Writer";
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Too many attempts. Try again in 7 seconds.");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
