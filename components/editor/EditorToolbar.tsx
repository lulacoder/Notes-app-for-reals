"use client";

import { useRef, type ChangeEvent } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { useFormatForDisplay } from "@tanstack/react-hotkeys";
import {
  Bold,
  ChevronDown,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  MoreHorizontal,
  Pilcrow,
  Quote,
  Redo2,
  RemoveFormatting,
  SquareCode,
  Strikethrough,
  Table,
  Underline,
  Undo2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { ToolbarButton } from "./ToolbarButton";

interface EditorToolbarProps {
  editor: Editor;
  onEditLink: () => void;
  onImageUpload?: (file: File) => Promise<string>;
  disabled?: boolean;
}

const HEADINGS = [
  { level: 1, label: "Heading 1", icon: Heading1 },
  { level: 2, label: "Heading 2", icon: Heading2 },
  { level: 3, label: "Heading 3", icon: Heading3 },
] as const;

export function EditorToolbar({ editor, onEditLink, onImageUpload, disabled = false }: EditorToolbarProps) {
  // TipTap's own shortcuts, labeled for the user's platform.
  const formatForDisplay = useFormatForDisplay();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const linkChosen = useRef(false);
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
      heading: HEADINGS.find(({ level }) => editor.isActive("heading", { level }))?.level ?? null,
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      taskList: editor.isActive("taskList"),
      link: editor.isActive("link"),
    }),
  });

  async function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Cleared so the same image can be chosen again.
    input.value = "";
    if (!file || !onImageUpload) return;
    const url = await onImageUpload(file);
    editor.chain().focus().setImage({ src: url }).run();
  }

  function insertTable() {
    editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  }

  const styleLabel = HEADINGS.find(({ level }) => level === state.heading)?.label ?? "Text";

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      inert={disabled}
      className={cn(
        "flex min-w-0 items-center gap-0.5 overflow-x-auto p-1 [scrollbar-width:none]",
        disabled && "opacity-50",
      )}
    >
      <ToolbarButton
        label="Undo"
        shortcut={formatForDisplay("Mod+Z")}
        disabled={!state.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2 />
      </ToolbarButton>
      <ToolbarButton
        label="Redo"
        shortcut={formatForDisplay("Mod+Shift+Z")}
        disabled={!state.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2 />
      </ToolbarButton>

      <ToolbarDivider />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Text style: ${styleLabel}`}
            className="h-9 gap-0.5 px-1.5 text-muted-foreground hover:text-foreground md:h-8 md:w-26 md:justify-between md:px-2"
          >
            <Pilcrow className="md:hidden" />
            <span className="hidden md:inline">{styleLabel}</span>
            <ChevronDown className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44 max-md:*:min-h-10">
          <DropdownMenuItem onClick={() => editor.chain().focus().setParagraph().run()}>
            <Pilcrow />
            Text
          </DropdownMenuItem>
          {HEADINGS.map(({ level, label, icon: Icon }) => (
            <DropdownMenuItem key={level} onClick={() => editor.chain().focus().setHeading({ level }).run()}>
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <ToolbarDivider />

      <ToolbarButton
        label="Bold"
        shortcut={formatForDisplay("Mod+B")}
        active={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        shortcut={formatForDisplay("Mod+I")}
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic />
      </ToolbarButton>
      {/* Buttons marked xl are in the overflow menu when space is tight. */}
      <div className="hidden items-center gap-0.5 xl:flex">
        <ToolbarButton
          label="Underline"
          shortcut={formatForDisplay("Mod+U")}
          active={state.underline}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          shortcut={formatForDisplay("Mod+Shift+S")}
          active={state.strike}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough />
        </ToolbarButton>
      </div>

      <ToolbarDivider />

      <ToolbarButton
        label="Checklist"
        shortcut={formatForDisplay("Mod+Shift+9")}
        active={state.taskList}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        <ListTodo />
      </ToolbarButton>
      <ToolbarButton
        label="Bullet list"
        shortcut={formatForDisplay("Mod+Shift+8")}
        active={state.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        shortcut={formatForDisplay("Mod+Shift+7")}
        active={state.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered />
      </ToolbarButton>

      <div className="hidden items-center gap-0.5 xl:flex">
        <ToolbarDivider />
        <ToolbarButton label="Link" active={state.link} onClick={onEditLink}>
          <Link />
        </ToolbarButton>
        {onImageUpload && (
          <ToolbarButton label="Image" onClick={() => fileInputRef.current?.click()}>
            <ImageIcon />
          </ToolbarButton>
        )}
        <ToolbarButton label="Table" onClick={insertTable}>
          <Table />
        </ToolbarButton>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label="More formatting"
            title="More formatting"
            className="size-9 p-0 text-muted-foreground hover:text-foreground max-[389px]:w-8 md:size-8"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-48 max-md:**:[[role=menuitem]]:min-h-10"
          onCloseAutoFocus={(event) => {
            if (!linkChosen.current) return;
            // The link field takes focus once the menu is done with it.
            linkChosen.current = false;
            event.preventDefault();
            onEditLink();
          }}
        >
          <div className="xl:hidden">
            <DropdownMenuItem onClick={() => editor.chain().focus().toggleUnderline().run()}>
              <Underline />
              Underline
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => editor.chain().focus().toggleStrike().run()}>
              <Strikethrough />
              Strikethrough
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                linkChosen.current = true;
              }}
            >
              <Link />
              Link
            </DropdownMenuItem>
            {onImageUpload && (
              <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                <ImageIcon />
                Image
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={insertTable}>
              <Table />
              Table
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </div>
          <DropdownMenuItem onClick={() => editor.chain().focus().toggleBlockquote().run()}>
            <Quote />
            Quote
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code />
            Inline code
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
            <SquareCode />
            Code block
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => editor.chain().focus().setHorizontalRule().run()}>
            <Minus />
            Divider
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>
            <RemoveFormatting />
            Clear formatting
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageChange} className="hidden" />
    </div>
  );
}

function ToolbarDivider() {
  return <Separator orientation="vertical" className="mx-0.5 h-4! shrink-0 md:mx-1" />;
}
