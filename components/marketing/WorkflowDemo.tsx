"use client";

import { useState } from "react";
import {
  ArrowLeft,
  Check,
  Columns3,
  FileText,
  Link2,
  ListPlus,
} from "lucide-react";
import styles from "./previews.module.css";

const task = "Pick a paint color";

// A self-contained example. No workspace or account is needed.
export function WorkflowDemo() {
  const [created, setCreated] = useState(false);
  const [onBoard, setOnBoard] = useState(false);

  function switchView() {
    if (!created) setCreated(true);
    setOnBoard(!onBoard);
  }

  return (
    <div className={styles.demo}>
      <div aria-live="polite" aria-atomic="true">
        {onBoard ? (
          <div key="board">
            <span>
              <Columns3 />
              Weekend projects / To do
            </span>
            <h3>{task}</h3>
            <p>
              <Link2 />
              Linked to Studio refresh
            </p>
          </div>
        ) : (
          <div key="note">
            <span>
              <FileText />
              Studio refresh
            </span>
            <p>Try something warm for the wall behind the desk.</p>
            <mark>{task}</mark>
          </div>
        )}
      </div>
      <div className={styles.actions}>
        <button type="button" onClick={switchView}>
          {onBoard ? (
            <>
              <ArrowLeft />
              Open source note
            </>
          ) : created ? (
            <>
              <Columns3 />
              View task
            </>
          ) : (
            <>
              <ListPlus />
              Create task
            </>
          )}
        </button>
        {created && (
          <span>
            <Check />
            Task created
          </span>
        )}
      </div>
    </div>
  );
}
