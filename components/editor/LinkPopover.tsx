"use client";

import { useState, type FormEvent } from "react";
import { posToDOMRect, type Editor } from "@tiptap/react";
import { ExternalLink, Unlink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";

interface LinkPopoverProps {
  editor: Editor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Adds, changes, or removes the link at the selection.
export function LinkPopover({ editor, open, onOpenChange }: LinkPopoverProps) {
  const [anchor] = useState(() => ({
    current: {
      getBoundingClientRect() {
        const { from, to } = editor.state.selection;
        return posToDOMRect(editor.view, from, to);
      },
    },
  }));

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        align="start"
        sideOffset={8}
        collisionPadding={12}
        className="w-80 max-w-[calc(100vw-1.5rem)] p-2"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          editor.commands.focus(undefined, { scrollIntoView: false });
        }}
      >
        <LinkForm editor={editor} onDone={() => onOpenChange(false)} />
      </PopoverContent>
    </Popover>
  );
}

interface LinkFormProps {
  editor: Editor;
  onDone: () => void;
}

// Mounts each time the popover opens, so it starts from the link under the caret.
function LinkForm({ editor, onDone }: LinkFormProps) {
  const [current] = useState(() => String(editor.getAttributes("link").href ?? ""));
  const [value, setValue] = useState(current);

  function removeLink() {
    editor.chain().extendMarkRange("link").unsetLink().run();
    onDone();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const href = linkHref(value);
    if (!href) {
      if (current) removeLink();
      else onDone();
      return;
    }
    if (editor.state.selection.empty && !current) {
      // Nothing is selected to turn into a link, so write the address itself.
      editor.commands.insertContent({
        type: "text",
        text: value.trim(),
        marks: [{ type: "link", attrs: { href } }],
      });
    } else {
      editor.chain().extendMarkRange("link").setLink({ href }).run();
    }
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2">
      <Input
        autoFocus
        aria-label="Link address"
        placeholder="Paste or type a link"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="h-9 min-w-0 flex-1"
      />
      {current && (
        <>
          <Button asChild variant="ghost" size="icon" className="text-muted-foreground">
            <a href={current} target="_blank" rel="noopener noreferrer" aria-label="Open link" title="Open link">
              <ExternalLink />
            </a>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label="Remove link"
            title="Remove link"
            onClick={removeLink}
          >
            <Unlink />
          </Button>
        </>
      )}
      <Button type="submit">{current ? "Save" : "Add"}</Button>
    </form>
  );
}

// "example.com" means the website, not a page next to this note.
export function linkHref(value: string): string {
  const address = value.trim();
  if (!address || /^([a-z][a-z\d+.-]*:\/\/|mailto:|tel:|sms:|[/#])/i.test(address)) return address;
  return /^[^\s/@]+@[^\s/@]+$/.test(address) ? `mailto:${address}` : `https://${address}`;
}
