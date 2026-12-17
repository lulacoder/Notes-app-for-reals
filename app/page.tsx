import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-session";
import { LandingPage } from "@/components/marketing/LandingPage";

export default function Home() {
  return (
    <>
      {/* Keep the page outside Suspense: as a fallback it would be replaced, replaying its animations. */}
      <Suspense fallback={null}>
        <RedirectSignedInUser />
      </Suspense>
      <LandingPage />
    </>
  );
}

async function RedirectSignedInUser() {
  const session = await getAuthSession();
  if (session && !session.user.banned) redirect("/notes");
  return null;
}
