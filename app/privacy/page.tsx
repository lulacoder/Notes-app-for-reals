import type { Metadata } from "next";
import { ArrowLeft, ArrowUp, ArrowUpRight, CalendarDays, ChevronDown } from "lucide-react";
import { Brand } from "@/components/marketing/Brand";
import { NavigationLink } from "@/components/marketing/NavigationLink";
import { paperTrailFonts } from "@/components/marketing/paperTrailFonts";
import styles from "./privacy.module.css";

export const metadata: Metadata = {
  title: "Privacy policy | Noteworthy",
  description: "How Noteworthy handles account information and workspace content.",
};

const sections = [
  {
    id: "information",
    label: "Your information",
    title: "Information we handle",
    content: (
      <>
        <p>
          When you create an account, Noteworthy stores your name, email address, and account and session information.
          If you use a password, the authentication service stores a protected password rather than a plain-text
          password.
        </p>
        <p>
          We also store the content you add, such as notes, canvases, boards, tags, uploaded images, and saved versions.
          The service may process technical information, such as IP address and browser information, to operate and
          secure sessions.
        </p>
      </>
    ),
  },
  {
    id: "google",
    label: "Google sign-in",
    title: "Signing in with Google",
    content: (
      <>
        <p>
          If you choose Google sign-in, Google provides your account identifier, email address, name, and, if available,
          profile image. Noteworthy uses this information to identify you, create or connect your account, and sign you
          in. The authentication service may store Google authentication tokens to support the sign-in connection.
        </p>
        <p>
          Noteworthy requests basic sign-in information. It does not request access to your Google Drive, Gmail, or
          other Google content as part of this sign-in.
        </p>
        <p>
          Noteworthy&apos;s use and transfer of information received from Google APIs will adhere to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy">
            Google API Services User Data Policy
          </a>
          , including its Limited Use requirements.
        </p>
      </>
    ),
  },
  {
    id: "sharing",
    label: "Use and sharing",
    title: "How information is used and shared",
    content: (
      <>
        <p>
          We use account and workspace information to provide the service, save and display your work, maintain
          sessions, and manage security and support. Noteworthy uses Convex for its backend, database, authentication
          data, and file storage, and Vercel to host the web application. Google handles Google sign-in when you choose
          it. These providers process information as needed to provide their services.
        </p>
        <p>
          Administrators can manage accounts and handle support or security issues. Please avoid storing information you
          do not want processed by the service.
        </p>
      </>
    ),
  },
  {
    id: "assistant",
    label: "AI assistant",
    title: "The AI assistant",
    content: (
      <>
        <p>
          The assistant is optional, and nothing is sent to an AI provider until you ask it something. When you do, your
          question, the earlier messages in that conversation, and the notes, boards, and canvases it reads to answer
          are sent to an AI provider. Free questions go to Anthropic. If you add your own API key, they go to the
          provider you chose, Anthropic or Google, under your own agreement with that provider.
        </p>
        <p>
          On the free tier of the Gemini API, Google uses what is sent to improve its products, and people may review
          it. Do not use a free-tier Gemini key with sensitive, confidential, or personal content.
        </p>
        <p>
          Noteworthy stores your conversations with the assistant, including what it read to answer, until you delete
          them. If you add an API key, it is encrypted before it is stored, used only to answer your questions, and
          deleted when you remove it.
        </p>
      </>
    ),
  },
  {
    id: "storage",
    label: "Cookies and storage",
    title: "Cookies and local storage",
    content: (
      <>
        <p>
          Noteworthy uses authentication cookies to keep you signed in. It also uses browser storage for some interface
          preferences, temporary canvas drafts, note titles, and offline copies of notes you open. Edits saved on this
          device sync to your account when you reconnect. Signing out hides offline notes. Clearing site data removes
          local copies, including unsynced writing. Your browser can clear this information, which may sign you out,
          reset preferences, or remove a draft.
        </p>
      </>
    ),
  },
  {
    id: "retention",
    label: "Retention and choices",
    title: "Retention and your choices",
    content: (
      <>
        <p>
          Your workspace information remains in the service until it is deleted. Some items may first move to trash or
          have saved versions; backups and service-provider records may remain after deletion. You can delete supported
          workspace items in the app. To request account deletion or ask about your information, contact us below.
        </p>
        <p>
          You can manage Noteworthy&apos;s access to your Google account from your Google Account&apos;s third-party
          connections. Removing access can affect Google sign-in.
        </p>
      </>
    ),
  },
  {
    id: "contact",
    label: "Contact",
    title: "Contact",
    content: (
      <>
        <p>
          For privacy questions or requests, email{" "}
          <a href="mailto:leultesfaye0755@gmail.com">leultesfaye0755@gmail.com</a>.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    label: "Policy updates",
    title: "Changes to this policy",
    content: (
      <>
        <p>
          We may update this page as the service changes. The date at the top shows when the policy was last updated.
        </p>
      </>
    ),
  },
];

function PrivacyArtwork() {
  return (
    <div aria-hidden="true">
      <div className={styles.note}>
        <svg
          viewBox="0 0 120 88"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="4"
        >
          <rect x="14" y="16" width="96" height="62" rx="6" fill="currentColor" />
          <rect x="10" y="12" width="96" height="62" rx="6" fill="#fffdf4" />
          <path d="M13 71 48 41m55 30L68 41" />
          <path d="M12 15 53 49q5 4 10 0l41-34q-1-3-6-3H18q-5 0-6 3Z" fill="#b9d1ff" />
          <path d="M58 58 47 47c-7-9 5-16 11-8 6-8 18-1 11 8Z" fill="#ff8fae" strokeWidth="3" />
        </svg>
      </div>
      <svg
        className={styles.lock}
        viewBox="0 0 176 162"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="4"
      >
        <path d="M47 67V49a34 34 0 0 1 68 0v18h-17V49a17 17 0 0 0-34 0v18Z" fill="#a7c6ff" />
        <rect x="31" y="60" width="100" height="83" rx="16" fill="currentColor" />
        <rect x="27" y="56" width="100" height="83" rx="16" fill="#ffdc45" />
        <path d="M40 88V74q0-6 6-6h15" stroke="#fff7c9" strokeWidth="6" />
        <path d="M72 98a10 10 0 1 1 10 0l4 16H68Z" fill="currentColor" />
        <path d="M147 12q3 20 20 22-17 3-20 23-3-20-20-23 17-2 20-22Z" fill="#ffb0ca" strokeWidth="3" />
        <path d="M23 38 11 28m22-2-6-13M17 49 6 46" />
      </svg>
    </div>
  );
}

function Contents() {
  return (
    <ol className={styles.links}>
      {sections.map(({ id, label }, index) => (
        <li key={id}>
          <a href={`#${id}`}>
            <span aria-hidden="true">0{index + 1}</span>
            {label}
            <ArrowUpRight size={17} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ol>
  );
}

export default function PrivacyPage() {
  return (
    <div id="privacy-top" className={`${styles.page} ${paperTrailFonts}`}>
      <a href="#policy" className={styles.skip}>
        Skip to policy
      </a>
      <header className={styles.header}>
        <NavigationLink href="/" aria-label="Noteworthy home">
          <Brand />
        </NavigationLink>
        <NavigationLink className={styles.back} href="/">
          <ArrowLeft size={17} />
          Back <span className={styles.backLabel}>to Noteworthy</span>
        </NavigationLink>
      </header>
      <main>
        <div className={styles.hero}>
          <div className={styles.intro}>
            <PrivacyArtwork />
            <h1>
              Privacy{" "}
              <span>
                policy
                <svg
                  viewBox="0 0 300 25"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                >
                  <path d="M5 19Q138-2 294 9Q180 8 92 21" />
                </svg>
              </span>
            </h1>
            <p>How your account and the things you create are handled in Noteworthy.</p>
            <div className={styles.updated}>
              <CalendarDays size={16} aria-hidden="true" />
              <span>
                Last updated <time dateTime="2026-12-24">December 24, 2026</time>
              </span>
            </div>
          </div>
        </div>
        <div className={styles.layout}>
          <nav className={styles.index} aria-label="Policy sections">
            <div className={styles.desktop}>
              <p>On this page</p>
              <Contents />
            </div>
            <details className={styles.mobile}>
              <summary>
                On this page <ChevronDown aria-hidden="true" />
              </summary>
              <Contents />
            </details>
          </nav>
          <article className={styles.content} id="policy" aria-label="Privacy policy">
            {sections.map(({ id, title, content }, index) => (
              <section key={id} id={id} aria-labelledby={`${id}-title`}>
                <h2 id={`${id}-title`}>
                  <span aria-hidden="true">0{index + 1}</span>
                  {title}
                </h2>
                {content}
              </section>
            ))}
          </article>
        </div>
      </main>
      <footer className={styles.footer}>
        <div>
          <NavigationLink href="/" aria-label="Noteworthy home">
            <Brand />
          </NavigationLink>
          <a className={styles.up} href="#privacy-top">
            Back to top <ArrowUp size={16} />
          </a>
        </div>
      </footer>
    </div>
  );
}
