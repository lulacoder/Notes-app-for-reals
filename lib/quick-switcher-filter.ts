import { defaultFilter } from "cmdk";

const PHRASE_SCORE = 0.1;
const WORDS_SCORE = 0.05;

/**
 * Ranks a quick switcher result from 0 (hidden) to 1. Titles and tags match fuzzily. Fuzzy
 * matching takes hundreds of milliseconds on long text, so a note's text has to contain the
 * phrase, or every word of it, and ranks below a good title match.
 */
export function scoreDocument(title: string, tags: string[], lowerCaseText: string, search: string): number {
  const term = search.trim().toLowerCase();
  if (!term) return 1;
  const score = defaultFilter(title, search, tags) ?? 0;
  if (lowerCaseText.includes(term)) return Math.max(score, PHRASE_SCORE);
  const heading = `${title} ${tags.join(" ")}`.toLowerCase();
  const hasEveryWord = term.split(/\s+/).every((word) => heading.includes(word) || lowerCaseText.includes(word));
  return hasEveryWord ? Math.max(score, WORDS_SCORE) : score;
}
