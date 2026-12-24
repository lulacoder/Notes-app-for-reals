"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { ExternalLink, Loader2 } from "lucide-react";

import { api } from "@/convex/_generated/api";
import type { AiProvider } from "@/convex/lib/aiModels";
import { Button } from "@/components/ui/button";
import { describeRequestError, PROVIDER_NAMES } from "@/lib/assistant";
import { cn } from "@/lib/utils";

const PROVIDERS: { id: AiProvider; summary: string }[] = [
  { id: "google", summary: "Has a free tier" },
  { id: "anthropic", summary: "Pay for what you use" },
];

/** Account settings for the assistant: the free allowance, and a guide to adding your own key. */
export function AssistantKeySection() {
  const { isAuthenticated } = useConvexAuth();
  const status = useQuery(api.ai.status, isAuthenticated ? {} : "skip");
  const removeKey = useMutation(api.ai.removeKey);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  if (!status || (!status.canAddKey && !status.free)) return null;

  async function handleRemove() {
    setRemoving(true);
    setError("");
    try {
      await removeKey();
    } catch (cause) {
      console.error("Failed to remove the key:", cause);
      setError("Could not remove the key. Try again.");
    }
    setRemoving(false);
  }

  return (
    <div id="assistant" className="w-full scroll-mt-4 px-5 pb-8 sm:px-10">
      <section aria-labelledby="assistant-heading" className="mx-auto max-w-xl rounded-xl border bg-card p-5 sm:p-6">
        <h2 id="assistant-heading" className="text-lg font-medium">
          Assistant
        </h2>
        {status.key ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Using your {PROVIDER_NAMES[status.key.provider].product} key ending in{" "}
              <span className="font-mono text-foreground">{status.key.last4}</span>. There is no question limit in
              Noteworthy. {PROVIDER_NAMES[status.key.provider].company}’s own limits and prices apply.
            </p>
            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
            <Button
              variant="outline"
              className="mt-5 max-sm:h-10"
              disabled={removing}
              onClick={() => void handleRemove()}
            >
              {removing ? "Removing..." : "Remove key"}
            </Button>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {status.free
                ? `You have ${status.free.remaining} of ${status.free.limit} free questions left this month.${status.canAddKey ? " Add your own API key to ask as many as you like." : ""}`
                : "Add your own API key to ask questions about your notes."}
            </p>
            {status.canAddKey && <AddKeyForm />}
          </>
        )}
      </section>
    </div>
  );
}

function AddKeyForm() {
  const saveKey = useAction(api.ai.saveKey);
  const [provider, setProvider] = useState<AiProvider>("google");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const apiKey = String(new FormData(event.currentTarget).get("apiKey") ?? "");
    setSaving(true);
    setError("");
    try {
      // The section shows the saved key as soon as the server has it.
      await saveKey({ provider, apiKey });
    } catch (cause) {
      console.error("Failed to save the key:", cause);
      setError(describeRequestError(cause));
    }
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-5">
      <fieldset disabled={saving}>
        <legend className="text-sm font-medium">Where is your key from?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {PROVIDERS.map(({ id, summary }) => (
            <label
              key={id}
              className={cn(
                "cursor-pointer rounded-lg border px-3 py-2.5 text-sm has-focus-visible:ring-2 has-focus-visible:ring-ring",
                provider === id ? "border-primary bg-primary/5" : "hover:bg-accent",
              )}
            >
              <input
                type="radio"
                name="provider"
                value={id}
                checked={provider === id}
                onChange={() => {
                  setProvider(id);
                  setError("");
                }}
                className="sr-only"
              />
              <span className="block font-medium">
                {PROVIDER_NAMES[id].company} {PROVIDER_NAMES[id].product}
              </span>
              <span className="block text-xs text-muted-foreground">{summary}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {provider === "google" ? <GeminiGuide /> : <ClaudeGuide />}

      <fieldset key={provider} disabled={saving} className="space-y-4">
        <label className="block text-sm">
          {PROVIDER_NAMES[provider].product} API key
          <input
            name="apiKey"
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            maxLength={500}
            className="mt-2 block w-full rounded-md border bg-background px-3 py-2 font-mono text-base sm:text-sm"
          />
        </label>
        {provider === "google" && (
          <label className="flex items-start gap-2.5 text-sm leading-relaxed">
            <input type="checkbox" name="accept" required className="mt-1 size-4 shrink-0 accent-primary" />
            I’m 18 or older, and I understand that on the free tier Google can use and review the notes the assistant
            reads.
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="max-sm:h-10">
          {saving && <Loader2 className="animate-spin" />}
          {saving ? "Checking key..." : "Save key"}
        </Button>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Your key is encrypted before it’s stored, and is only used to answer your questions. You can remove it at any
          time.
        </p>
      </fieldset>
    </form>
  );
}

function GeminiGuide() {
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>
          Open <GuideLink href="https://aistudio.google.com/apikey">API keys in Google AI Studio</GuideLink> and sign in
          with your Google account.
        </li>
        <li>Accept the terms if you’re asked to, then choose “Create API key”.</li>
        <li>Copy the key and paste it below. A new key can take a minute to start working.</li>
      </ol>
      <div className="rounded-lg border bg-muted/50 p-3.5">
        <p className="font-medium">Don’t use the free tier with private notes</p>
        <p className="mt-1 text-muted-foreground">
          Google uses what you send on its free tier to improve its products, and people may review it. That includes
          your questions and every note the assistant reads. Turning on billing for your Google project stops this.
          Google requires billing for users in the European Economic Area, Switzerland and the UK.
        </p>
      </div>
    </div>
  );
}

function ClaudeGuide() {
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>
          Open <GuideLink href="https://platform.claude.com/keys/api-keys">API keys in the Claude Console</GuideLink>{" "}
          and sign in, or create an account.
        </li>
        <li>Choose “Create key”. If you’re offered other ways to connect, choose “Somewhere else”.</li>
        <li>Copy the key and paste it below. The Console only shows it once.</li>
      </ol>
      <p className="text-muted-foreground">
        Anthropic bills your Console account for what you use, and you may need to add credit first. Claude Max, Ultra
        and Team plans include{" "}
        <GuideLink href="https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers">
          monthly API credits
        </GuideLink>{" "}
        that you can claim. Other Claude plans don’t cover API use.
      </p>
    </div>
  );
}

function GuideLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-primary underline decoration-primary/40 underline-offset-3 hover:decoration-primary"
    >
      {children}
      <ExternalLink className="ml-1 inline size-3.5 align-[-0.125em]" aria-label="(opens in a new tab)" />
    </a>
  );
}
