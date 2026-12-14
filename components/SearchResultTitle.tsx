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

function Match({ match, excerpt }: { match: RegExpExecArray; excerpt?: boolean }) {
  const { input, index } = match;
  const end = index + match[0].length;
  const from = excerpt ? Math.max(0, index - 24) : 0;
  const to = excerpt ? end + 64 : input.length;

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
