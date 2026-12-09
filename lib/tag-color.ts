import type { CSSProperties } from "react";

interface TagColorProps {
  className?: string;
  style?: CSSProperties;
}

// Tags created in the app store a Tailwind class; seeded tags store a hex value.
export function tagColorProps(color: string): TagColorProps {
  return color.startsWith("#") ? { style: { backgroundColor: color } } : { className: color };
}
