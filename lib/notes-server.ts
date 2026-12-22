import { cacheLife } from "next/cache";
import { getFunctionName } from "convex/server";
import { api } from "@/convex/_generated/api";
import { preloadAuthQuery } from "@/lib/auth-server";
import type { PreloadedCanvases, PreloadedNotes, PreloadedTrashCount } from "@/lib/notes-data";

function isMissingFunction(error: unknown, name: string) {
  return error instanceof Error && error.message.includes(`Could not find public function for '${name}'.`);
}

// Production Convex hides missing-function details behind this generic error.
function isOpaqueServerError(error: unknown) {
  return error instanceof Error && /^\[Request ID: [^\]]+\] Server Error\s*$/.test(error.message);
}

async function preloadNotes(): Promise<PreloadedNotes> {
  try {
    return await preloadAuthQuery(api.notes.listNotePreviews);
  } catch (error) {
    if (!isMissingFunction(error, getFunctionName(api.notes.listNotePreviews)) && !isOpaqueServerError(error))
      throw error;
    console.warn("Note previews unavailable; falling back to full note summaries.", error);
    try {
      return await preloadNoteSummaries();
    } catch {
      throw error;
    }
  }
}

async function preloadNoteSummaries(): Promise<PreloadedNotes> {
  try {
    return await preloadAuthQuery(api.notes.listNoteSummaries);
  } catch (error) {
    if (!isMissingFunction(error, getFunctionName(api.notes.listNoteSummaries))) throw error;
    // Keep the legacy query name so the browser subscribes to a deployed function.
    return preloadAuthQuery(api.notes.listNotes);
  }
}

async function preloadCanvases(): Promise<PreloadedCanvases> {
  try {
    return await preloadAuthQuery(api.canvases.listCanvasSummaries);
  } catch (error) {
    if (!isMissingFunction(error, getFunctionName(api.canvases.listCanvasSummaries)) && !isOpaqueServerError(error))
      throw error;
    console.warn("Canvas summaries unavailable; falling back to the full canvas query.", error);
    try {
      return await preloadAuthQuery(api.canvases.listCanvases);
    } catch {
      throw error;
    }
  }
}

async function preloadTrashCount(): Promise<PreloadedTrashCount> {
  try {
    return await preloadAuthQuery(api.notes.countTrash);
  } catch (error) {
    if (!isMissingFunction(error, getFunctionName(api.notes.countTrash))) throw error;
    return preloadAuthQuery(api.notes.listTrash);
  }
}

// The layout and page share this result within a request. React's cache() can't do that, as each
// "use cache" function gets its own. Convex owns freshness across requests.
export async function getNotesData() {
  "use cache: private";
  cacheLife({ stale: 30 });
  const [preloadedNotes, preloadedCanvases, preloadedTags, preloadedTrashCount] = await Promise.all([
    preloadNotes(),
    preloadCanvases(),
    preloadAuthQuery(api.tags.listTags),
    preloadTrashCount(),
  ]);
  return { preloadedNotes, preloadedCanvases, preloadedTags, preloadedTrashCount };
}
