interface SearchResultTitleProps {
  title: string;
  content?: string;
  query: string;
  className: string;
}

export function SearchResultTitle({ title, content, query, className }: SearchResultTitleProps) {
  const label = title || "Untitled";
  const term = query.trim();
  if (!term) return <span className={className}>{label}</span>;

  // Both search engines allow fuzzy results. Only mark text we can quote literally.
  const pattern = new RegExp(term.replace(/[.*+?^$()|[\]\\]/g, "\\$&"), "iu");
  const titleMatch = pattern.exec(label);
  const bodyMatch = !titleMatch && content ? pattern.exec(content) : null;

  return (
    <>
      <span className={className}>{titleMatch ? <Match match={titleMatch} /> : label}</span>
      {bodyMatch && (
        <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground wrap-anywhere">
          <Match match={bodyMatch} excerpt />
        </span>
      )}
    </>
  );
}

// Note summaries normalize whitespace to single spaces. Finish the words at
// both edges, but keep long URLs from pushing the match out of the preview.
function excerptBounds(text: string, start: number, end: number) {
  const left = Math.max(0, start - 24);
  const right = Math.min(text.length, end + 64);
  let from = text[left] === " " ? left + 1 : left;
  let to = text[right - 1] === " " ? right - 1 : right;
  while (from > 0 && text[from - 1] !== " " && left - from < 16) from--;
  while (to < text.length && text[to] !== " " && to - right < 16) to++;

  if (from > 0 && text[from - 1] !== " ") {
    const space = text.slice(left, start).indexOf(" ");
    from = space === -1 ? left : left + space + 1;
  }
  if (to < text.length && text[to] !== " ") {
    const space = text.slice(end, right).lastIndexOf(" ");
    to = space === -1 ? right : end + space;
  }
  return { from, to };
}

function Match({ match, excerpt }: { match: RegExpExecArray; excerpt?: boolean }) {
  const { input, index } = match;
  const end = index + match[0].length;
  const { from, to } = excerpt ? excerptBounds(input, index, end) : { from: 0, to: input.length };

  return (
    <>
      {from > 0 && "…"}
      {input.slice(from, index)}
      <mark className="rounded-sm bg-primary/15 text-foreground">{match[0]}</mark>
      {input.slice(end, to)}
      {to < input.length && "…"}
    </>
  );
}
