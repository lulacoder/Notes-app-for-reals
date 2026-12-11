import { Bricolage_Grotesque, Caveat } from "next/font/google";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CloudOff,
  History,
  Keyboard,
  MousePointer2,
  Plus,
  Smartphone,
} from "lucide-react";
import { Brand } from "./Brand";
import { NavigationLink } from "./NavigationLink";
import { ProductPreviews } from "./ProductPreviews";
import { WorkflowDemo } from "./WorkflowDemo";
import styles from "./landing.module.css";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--display",
});
const hand = Caveat({ subsets: ["latin"], weight: "700", variable: "--hand" });

const projects = [
  {
    image: "study",
    title: "Study for finals",
    text: "Keep a note for each lecture. Tag them by subject and make a checklist of the topics to revisit.",
    tool: "notes",
  },
  {
    image: "studio",
    title: "Rethink a room",
    text: "Lay out furniture ideas on a canvas. Sketch the floor plan and connect each corner to a shopping list.",
    tool: "canvas",
  },
  {
    image: "planning",
    title: "Plan the week",
    text: "Give errands a due date and move each card from To do to Done as you go.",
    tool: "boards",
  },
];

const shortcuts = [
  { keys: ["G", "N"], action: "Go to notes" },
  { keys: ["G", "C"], action: "Go to canvas" },
  { keys: ["G", "B"], action: "Go to boards" },
  { keys: ["?"], action: "All shortcuts" },
];

const essentials = [
  {
    Icon: CloudOff,
    title: "Write offline",
    text: "Keep editing the text of notes you’ve opened on this device. Your changes sync when you reconnect.",
  },
  {
    Icon: History,
    title: "Bring back a draft",
    text: "Preview earlier versions of a note and restore the one you want. Deleted the whole note? Find it in the trash.",
  },
  {
    Icon: Smartphone,
    title: "Take it with you",
    text: "Install Noteworthy from your phone’s browser. Sign in with the same account to pick up where you left off.",
  },
];

const questions = [
  {
    question: "How do I put a note on a canvas?",
    answer:
      "Open a canvas and drag a note in from the sidebar. Add sticky notes, text, and shapes around it. Drag from a connection point to link two objects.",
  },
  {
    question: "What can I add while I’m writing?",
    answer:
      "Type / to bring up headings, checklists, images, tables, quotes, code blocks, and more. Select text to format it, add a link, or create a task.",
  },
  {
    question: "How do I find something I wrote?",
    answer:
      "Press ⌘ K on Mac or Ctrl K on Windows to search note titles, note text, and canvas titles. Inside a canvas, use ⌘ F or Ctrl F to jump to a matching item.",
  },
  {
    question: "What should I do before going offline?",
    answer:
      "Open the notes you need on that device while you’re signed in and online. Images may still need a connection. If a note also changes on another device, you can review your offline draft and choose which version to keep when you reconnect.",
  },
  {
    question: "Can I change the keyboard shortcuts?",
    answer:
      "Press ? in your workspace to open the shortcut list. Select Customize, then choose a shortcut to record a new key combination or reset it to its default.",
  },
];

function Hero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.collage}>
        <div aria-hidden="true">
          <div className={styles.sticky}>
            What if we
            <br />
            tried this?
            <svg
              viewBox="0 0 100 17"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.7"
              strokeLinecap="round"
            >
              <path d="M4 10Q41 2 95 6Q57 6 26 14" />
            </svg>
          </div>
          <div className={styles.photo}>
            <Image
              src="/images/marketing/studio.webp"
              alt=""
              width={600}
              height={400}
              sizes="(max-width: 700px) 27vw, (max-width: 1440px) 19vw, 275px"
              loading="eager"
            />
            Studio inspo
          </div>
          <svg
            className={styles.spark}
            viewBox="0 0 60 65"
            fill="none"
            stroke="#20211b"
            strokeWidth="2.8"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path
              d="M18 3Q19 22 35 24Q21 26 20 49Q15 28 2 26Q15 22 18 3Z"
              fill="#ffa9ce"
            />
            <path
              d="M45 29Q47 43 57 44Q46 46 46 61Q43 47 34 46Q44 43 45 29Z"
              fill="#ffc845"
            />
          </svg>
          <svg
            className={styles.curl}
            viewBox="0 0 128 81"
            fill="none"
            stroke="#29251f"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 4C-2 58 80 63 66 26C53-6 26 73 121 67M106 53L123 67L102 78" />
          </svg>
          <div className={styles.task}>
            Pick a paint color
            <small>
              <CalendarDays /> Saturday
            </small>
          </div>
          <svg
            className={styles.flower}
            viewBox="0 0 104 104"
            aria-hidden="true"
          >
            <g stroke="#fff" strokeWidth="6" fill="#231f1a">
              <path
                id="bloom"
                d="M52 17C63-9 90 6 81 29C108 27 107 61 86 62C110 85 73 101 65 83C66 109 29 104 34 81C10 100-3 64 18 59C-9 47 10 17 30 29C15 7 47-8 52 17Z"
              />
            </g>
            <use
              href="#bloom"
              stroke="#211f19"
              strokeWidth="2"
              fill="#ff936d"
            />
            <ellipse
              cx="52"
              cy="52"
              rx="23"
              ry="22"
              stroke="#221f1b"
              strokeWidth="2.5"
              fill="#ffdc45"
            />
            <path
              d="M45 44V50M58 43V49M40 56Q51 74 65 55"
              stroke="#231f1b"
              strokeLinecap="round"
              strokeWidth="3.4"
              fill="none"
            />
          </svg>
        </div>
        <h1 id="hero-title">
          Think outside
          <br />
          the{" "}
          <span className={styles.selection}>
            text box.
            <i />
            <i />
            <i />
            <i />
            <MousePointer2 aria-hidden="true" />
          </span>
        </h1>
        <p>
          Give your notes a canvas to spread out on and a board to track what
          happens next.
        </p>
        <NavigationLink href="/register" className={styles.cta}>
          Make your first note <ArrowRight />
        </NavigationLink>
      </div>
    </section>
  );
}

export function LandingPage() {
  return (
    <div
      className={`${styles.landing} ${display.variable} ${hand.variable}`}
      id="top"
    >
      <a className={styles.skipLink} href="#main">
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={styles.container}>
          <a href="#top" aria-label="Noteworthy home">
            <Brand />
          </a>
          <nav aria-label="Explore Noteworthy">
            <a href="#toolbox">Explore tools</a>
            <a href="#workflow">Try it</a>
            <a href="#ideas">Use cases</a>
            <a href="#faq">FAQ</a>
          </nav>
          <NavigationLink className={styles.signIn} href="/login">
            Sign in
          </NavigationLink>
          <NavigationLink className={styles.start} href="/register">
            Get started <ArrowUpRight size={17} />
          </NavigationLink>
        </div>
      </header>
      <main id="main">
        <Hero />
        <section
          className={styles.container}
          id="toolbox"
          aria-labelledby="tools-title"
        >
          <h2 id="tools-title">
            Inside the toolbox
            <svg
              className={styles.rays}
              viewBox="0 0 50 50"
              stroke="#315af3"
              strokeWidth="5"
              strokeLinecap="round"
              fill="none"
              aria-hidden="true"
            >
              <path d="M6 17L7 4M17 23L33 5M22 34L44 28" />
            </svg>
          </h2>
          <ProductPreviews />
        </section>
        <section
          className={styles.workflow}
          id="workflow"
          aria-labelledby="workflow-title"
        >
          <div className={`${styles.container} ${styles.twoCol}`}>
            <div>
              <h2 id="workflow-title">Turn a line into a task.</h2>
              <p>
                Select a sentence in a note and send it to a board. The task
                keeps a link back to the note, so you can always find the
                details.
              </p>
              <span className={styles.hint}>
                Try it with this note <ArrowRight aria-hidden="true" />
              </span>
            </div>
            <WorkflowDemo />
          </div>
        </section>
        <section
          className={styles.container}
          id="ideas"
          aria-labelledby="ideas-title"
        >
          <h2 id="ideas-title">What’s on your plate?</h2>
          <div className={styles.projects}>
            {projects.map(({ image, title, text, tool }) => (
              <a key={image} href={`#${tool}`}>
                <div>
                  <Image
                    src={`/images/marketing/${image}.webp`}
                    alt=""
                    width={600}
                    height={400}
                    sizes="(max-width: 700px) 84vw, (max-width: 1280px) 28vw, 360px"
                  />
                </div>
                <h3>
                  {title}
                  <ArrowUpRight aria-hidden="true" />
                </h3>
                <p>{text}</p>
              </a>
            ))}
          </div>
        </section>
        <section className={styles.shortcuts} aria-labelledby="shortcuts-title">
          <div className={`${styles.container} ${styles.twoCol}`}>
            <div>
              <Keyboard strokeWidth={1.5} size={44} aria-hidden="true" />
              <h2 id="shortcuts-title">Keep your hands on the keys.</h2>
              <p>
                Jump between tools with a couple of keystrokes. Press one key
                after the other, or set up your own shortcuts.
              </p>
            </div>
            <dl>
              {shortcuts.map(({ keys, action }) => (
                <div key={action}>
                  <dt>{action}</dt>
                  <dd>
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
        <section
          className={styles.container}
          id="offline"
          aria-labelledby="offline-title"
        >
          <h2 id="offline-title">Pick up where you left off.</h2>
          <div className={styles.essentials}>
            {essentials.map(({ Icon, title, text }) => (
              <article key={title}>
                <Icon size={33} strokeWidth={1.7} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section
          className={`${styles.container} ${styles.faq}`}
          id="faq"
          aria-labelledby="faq-title"
        >
          <h2 id="faq-title">A few questions</h2>
          <div>
            {questions.map(({ question, answer }) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className={styles.closing} aria-labelledby="closing-title">
          <div className={styles.container}>
            <h2 id="closing-title">What’s on your mind?</h2>
            <NavigationLink href="/register" className={styles.cta}>
              Start writing <ArrowRight />
            </NavigationLink>
          </div>
        </section>
      </main>
      <footer className={`${styles.container} ${styles.footer}`}>
        <a href="#top" aria-label="Back to top">
          <Brand />
        </a>
        <nav aria-label="Footer">
          <a href="#toolbox">Tools</a>
          <a href="#offline">Offline &amp; sync</a>
          <NavigationLink href="/privacy">Privacy</NavigationLink>
          <NavigationLink href="/login">
            Sign in <ArrowUpRight size={16} />
          </NavigationLink>
        </nav>
      </footer>
    </div>
  );
}
