"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import * as Tabs from "@radix-ui/react-tabs";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Columns3,
  FileText,
  Link2,
  Pin,
  Search,
  Shapes,
} from "lucide-react";
import styles from "./previews.module.css";

const tools = [
  {
    id: "canvas",
    title: "Canvas",
    Icon: Shapes,
    description:
      "Bring in a note, add sticky notes and freehand sketches, then draw arrows between related ideas.",
    Preview: CanvasPreview,
  },
  {
    id: "notes",
    title: "Notes",
    Icon: FileText,
    description:
      "Type / to add a checklist, image, table, or code block. Pin a favorite note and organize the rest with tags.",
    Preview: NotesPreview,
  },
  {
    id: "boards",
    title: "Task boards",
    Icon: Columns3,
    description:
      "Give a task a due date, link it to a note, and move it across columns as you make progress.",
    Preview: BoardPreview,
  },
  {
    id: "search",
    title: "Quick search",
    Icon: Search,
    description:
      "Search inside notes and across canvas titles. Try typing “desk” in the sample workspace.",
    Preview: SearchPreview,
  },
];

export function ProductPreviews() {
  const [active, setActive] = useState("canvas");

  // Project links and bookmarks from the previous landing page open the corresponding tool.
  useEffect(() => {
    function followLink() {
      const id = window.location.hash.slice(1);
      if (tools.some((tool) => tool.id === id)) setActive(id);
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, []);

  function selectTool(id: string) {
    setActive(id);
    if (tools.some((tool) => window.location.hash === "#" + tool.id)) {
      window.history.replaceState(null, "", "#" + id);
    }
  }

  return (
    <Tabs.Root
      className={styles.toolbox}
      orientation="vertical"
      value={active}
      onValueChange={selectTool}
    >
      <Tabs.List className={styles.tools} aria-label="Explore the tools">
        {tools.map(({ id, title, Icon, description }) => (
          <div key={id}>
            <span id={id} className={styles.anchor} />
            <Tabs.Trigger
              className={styles.tool}
              value={id}
              aria-describedby={active === id ? `${id}-description` : undefined}
            >
              <Icon aria-hidden="true" />
              {title}
              <ArrowRight aria-hidden="true" />
            </Tabs.Trigger>
            <div className={styles.description} aria-hidden={active !== id}>
              <p id={`${id}-description`}>{description}</p>
            </div>
          </div>
        ))}
      </Tabs.List>
      <div className={styles.stage}>
        {tools.map(({ id, Preview }) => (
          <Tabs.Content
            key={id}
            value={id}
            forceMount
            hidden={active !== id}
            className={`${styles.preview} ${styles[id]}`}
          >
            <Preview />
          </Tabs.Content>
        ))}
      </div>
    </Tabs.Root>
  );
}

function CanvasPreview() {
  return (
    <>
      <div className={styles.sheet}>
        <span>
          <FileText />
          Interior ideas
        </span>
        <h3>Studio refresh</h3>
        Warm wood, soft light, and room for plants.
        <Image
          src="/images/marketing/studio.webp"
          alt="A sunny studio with a wooden desk and plants"
          width={600}
          height={400}
          sizes="(max-width: 700px) 44vw, (max-width: 1280px) 25vw, 300px"
        />
      </div>
      <svg
        className={styles.loop}
        viewBox="0 0 115 64"
        strokeWidth="3"
        stroke="currentColor"
        fill="none"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M3 4Q35 82 110 30M89 27L111 29L101 48" />
      </svg>
      <svg
        className={styles.sun}
        viewBox="0 0 90 90"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M43 3L45 16M72 9L63 22M87 34L73 38M86 62L73 55M66 81L59 70M38 86L40 73M11 72L21 61M3 41L15 42M10 13L23 24" />
        <path d="M45 24C73 21 79 65 46 66C14 67 14 20 47 22" fill="#ffdb54" />
      </svg>
      <div className={styles.sticky}>
        Move the desk
        <br />
        by the window!
      </div>
    </>
  );
}

function NotesPreview() {
  return (
    <div className={styles.sheet}>
      <span>
        <Pin /> Pinned · Studio
      </span>
      <h3>Shopping list</h3>
      {["Light oak desk", "Adjustable lamp", "Two clay pots"].map((item, i) => (
        <label key={item}>
          <input type="checkbox" defaultChecked={i === 0} />
          <span>{item}</span>
        </label>
      ))}
    </div>
  );
}

function BoardPreview() {
  return (
    <div className={styles.columns}>
      <div>
        To do
        <div className={styles.sheet}>
          Pick a paint color
          <span>
            <CalendarDays /> Saturday
          </span>
          <span>
            <Link2 /> Studio refresh
          </span>
        </div>
        <div className={styles.sheet}>Repot the fern</div>
      </div>
      <div>
        Done
        <div className={styles.sheet}>
          Order the desk
          <span>
            <CheckCircle2 /> Completed
          </span>
        </div>
      </div>
    </div>
  );
}

const examples = [
  {
    title: "Studio refresh",
    Icon: FileText,
    text: "Move the desk by the window",
  },
  { title: "Studio floor plan", Icon: Shapes, text: "" },
  {
    title: "Shopping list",
    Icon: FileText,
    text: "Light oak desk, lamp, clay pots",
  },
  { title: "Weekend plans", Icon: FileText, text: "Pick a paint color" },
];

function SearchPreview() {
  const [query, setQuery] = useState("Studio");
  const matches = examples.filter(({ title, text }) =>
    (title + " " + text).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className={styles.sheet}>
      <label>
        <Search />
        <input
          type="search"
          aria-label="Search sample notes and canvases"
          placeholder="Search examples"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div aria-live="polite">
        {matches.map(({ Icon, title, text }) => (
          <div key={title}>
            <Icon />
            <div>
              {title}
              <small>{text || "Canvas"}</small>
            </div>
          </div>
        ))}
        {!matches.length && <p>No matches. Try “desk” or “studio”.</p>}
      </div>
    </div>
  );
}
