"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { TextSelection } from "@tiptap/pm/state";
import { Bold, Code, Italic, Link, ListPlus, Strikethrough, Underline } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ToolbarButton } from "./ToolbarButton";

interface SelectionMenuProps {
  editor: Editor;
  onEditLink: () => void;
  onCreateTask?: (selection: string) => void;
}

// Formatting and actions for the selected text, shown right above it.
export function SelectionMenu({ editor, onEditLink, onCreateTask }: SelectionMenuProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      code: editor.isActive("code"),
      link: editor.isActive("link"),
      codeBlock: editor.isActive("codeBlock"),
    }),
  });

  return (
    <BubbleMenu
      editor={editor}
      className="z-10"
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor, element, view, state }) => {
        const { selection, doc } = state;
        return (
          selection instanceof TextSelection &&
          !selection.empty &&
          // Code can't be formatted, so without tasks there is nothing to show.
          (!!onCreateTask || !editor.isActive("codeBlock")) &&
          (view.hasFocus() || element.contains(document.activeElement)) &&
          !!doc.textBetween(selection.from, selection.to, " ").trim()
        );
      }}
    >
      <div className="flex items-center gap-0.5 rounded-lg border bg-popover p-1 shadow-lg">
        {!state.codeBlock && (
          <>
            <ToolbarButton label="Bold" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
              <Bold />
            </ToolbarButton>
            <ToolbarButton
              label="Italic"
              active={state.italic}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic />
            </ToolbarButton>
            <ToolbarButton
              label="Underline"
              active={state.underline}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              className="max-sm:hidden"
            >
              <Underline />
            </ToolbarButton>
            <ToolbarButton
              label="Strikethrough"
              active={state.strike}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className="max-sm:hidden"
            >
              <Strikethrough />
            </ToolbarButton>
            <ToolbarButton
              label="Inline code"
              active={state.code}
              onClick={() => editor.chain().focus().toggleCode().run()}
              className="max-sm:hidden"
            >
              <Code />
            </ToolbarButton>
            <ToolbarButton label="Link" active={state.link} onClick={onEditLink}>
              <Link />
            </ToolbarButton>
            {onCreateTask && <Separator orientation="vertical" className="mx-1 h-4!" />}
          </>
        )}
        {onCreateTask && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-2 md:h-8"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const { selection, doc } = editor.state;
              const text = doc.textBetween(selection.from, selection.to, " ").trim();
              if (text) onCreateTask(text);
            }}
          >
            <ListPlus aria-hidden="true" />
            Create task
          </Button>
        )}
      </div>
    </BubbleMenu>
  );
}
