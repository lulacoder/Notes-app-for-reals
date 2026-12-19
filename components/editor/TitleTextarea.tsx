"use client";

import { useImperativeHandle, useLayoutEffect, useRef, type ComponentProps, type Ref } from "react";

import { cn } from "@/lib/utils";

interface TitleTextareaProps extends Omit<ComponentProps<"textarea">, "value" | "onChange" | "ref" | "rows"> {
  value: string;
  onValueChange: (value: string) => void;
  onEnter?: (field: HTMLTextAreaElement) => void;
  ref?: Ref<HTMLTextAreaElement | null>;
}

// A title is one line of text. It wraps and grows so all of it can be read.
export function TitleTextarea({
  value,
  onValueChange,
  onEnter,
  onKeyDown,
  className,
  ref,
  ...props
}: TitleTextareaProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle<HTMLTextAreaElement | null, HTMLTextAreaElement | null>(ref, () => field.current, []);

  // CSS sizes the field where field-sizing is supported.
  useLayoutEffect(() => {
    if (globalThis.CSS?.supports?.("field-sizing", "content")) return;
    function fit() {
      if (!field.current) return;
      field.current.style.height = "auto";
      field.current.style.height = `${field.current.scrollHeight}px`;
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);

  return (
    <textarea
      enterKeyHint="done"
      {...props}
      ref={field}
      rows={1}
      value={value}
      onChange={({ currentTarget }) => {
        const typed = currentTarget.value;
        const next = singleLine(typed);
        if (next !== typed) {
          // Keep the caret after pasted text once its line breaks become spaces.
          const caret = singleLine(typed.slice(0, currentTarget.selectionEnd)).length;
          currentTarget.value = next;
          currentTarget.setSelectionRange(caret, caret);
        }
        onValueChange(next);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onEnter?.(event.currentTarget);
      }}
      className={cn(
        "block w-full resize-none overflow-hidden bg-transparent wrap-anywhere field-sizing-content",
        className,
      )}
    />
  );
}

function singleLine(text: string) {
  return text.replace(/[\r\n]+/g, " ");
}
