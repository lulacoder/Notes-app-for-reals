import { useEffect } from "react";

// The boards page falls back to the first board when its address names none, or one that is
// gone, so the address alone doesn't tell which board is open.
let shownBoardId: string | null = null;

/** Call with the board that the boards page shows. */
export function useShownBoard(id: string | null) {
  useEffect(() => {
    shownBoardId = id;
    return () => {
      shownBoardId = null;
    };
  }, [id]);
}

/** The ID of the note, canvas or board that the page at this path shows. */
export function openDocumentId(pathname: string): string | undefined {
  if (pathname === "/kanban") return shownBoardId ?? undefined;
  return pathname.match(/^\/(?:notes|canvas)\/([a-z0-9]+)$/i)?.[1];
}
