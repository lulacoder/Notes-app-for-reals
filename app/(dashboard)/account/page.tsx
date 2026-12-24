import { AssistantKeySection } from "@/components/assistant/AssistantKeySection";
import { AccountSettings } from "@/components/auth/AccountSettings";
import { getReturnPath } from "@/lib/auth-redirects";
import { KeyboardShortcutsSection } from "./KeyboardShortcutsSection";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  return (
    <div className="w-full overflow-y-auto">
      <AccountSettings
        returnTo={getReturnPath(params.next)}
        connectGoogle={params.connect === "google"}
        oauthError={typeof params.error === "string" ? params.error : undefined}
      />
      <AssistantKeySection />
      <KeyboardShortcutsSection />
    </div>
  );
}
