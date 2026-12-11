"use client";

import type { Editor } from "@tiptap/react";
import { useState, useEffect, useCallback, useRef, type CSSProperties } from "react";
import { useHotkeys } from "@tanstack/react-hotkeys";
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Minus,
  Image as ImageIcon,
  ListTodo,
  Table,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface SlashCommandMenuProps {
  editor: Editor;
  onImageUpload?: (file: File) => Promise<string>;
}

interface CommandDefinition {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
}

// Static command definitions (no refs or dynamic content)
const COMMAND_DEFINITIONS: CommandDefinition[] = [
  {
    id: "heading1",
    title: "Heading 1",
    description: "Large section heading",
    icon: <Heading1 className="size-4" />,
  },
  {
    id: "heading2",
    title: "Heading 2",
    description: "Medium section heading",
    icon: <Heading2 className="size-4" />,
  },
  {
    id: "heading3",
    title: "Heading 3",
    description: "Small section heading",
    icon: <Heading3 className="size-4" />,
  },
  {
    id: "taskList",
    title: "Checklist",
    description: "Track to-dos with checkboxes",
    icon: <ListTodo className="size-4" />,
  },
  {
    id: "bulletList",
    title: "Bullet List",
    description: "Create a simple bullet list",
    icon: <List className="size-4" />,
  },
  {
    id: "numberedList",
    title: "Numbered List",
    description: "Create a numbered list",
    icon: <ListOrdered className="size-4" />,
  },
  {
    id: "quote",
    title: "Quote",
    description: "Capture a quote",
    icon: <Quote className="size-4" />,
  },
  {
    id: "codeBlock",
    title: "Code Block",
    description: "Add a code snippet",
    icon: <Code className="size-4" />,
  },
  {
    id: "divider",
    title: "Divider",
    description: "Horizontal line separator",
    icon: <Minus className="size-4" />,
  },
  {
    id: "image",
    title: "Image",
    description: "Upload an image",
    icon: <ImageIcon className="size-4" />,
  },
  {
    id: "table",
    title: "Table",
    description: "Insert a table",
    icon: <Table className="size-4" />,
  },
];

export function SlashCommandMenu({ editor, onImageUpload }: SlashCommandMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [position, setPosition] = useState<CSSProperties>({});
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filter commands based on query
  const filteredCommands = COMMAND_DEFINITIONS.filter(
    (cmd) =>
      cmd.title.toLowerCase().includes(query.toLowerCase()) ||
      cmd.description.toLowerCase().includes(query.toLowerCase())
  );

  // Execute command by ID
  const executeCommand = useCallback((commandId: string) => {
    switch (commandId) {
      case "heading1":
        editor.chain().focus().toggleHeading({ level: 1 }).run();
        break;
      case "heading2":
        editor.chain().focus().toggleHeading({ level: 2 }).run();
        break;
      case "heading3":
        editor.chain().focus().toggleHeading({ level: 3 }).run();
        break;
      case "taskList":
        editor.chain().focus().toggleTaskList().run();
        break;
      case "bulletList":
        editor.chain().focus().toggleBulletList().run();
        break;
      case "numberedList":
        editor.chain().focus().toggleOrderedList().run();
        break;
      case "quote":
        editor.chain().focus().toggleBlockquote().run();
        break;
      case "codeBlock":
        editor.chain().focus().toggleCodeBlock().run();
        break;
      case "divider":
        editor.chain().focus().setHorizontalRule().run();
        break;
      case "image":
        fileInputRef.current?.click();
        break;
      case "table":
        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        break;
    }
  }, [editor]);

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImageUpload) {
      const url = await onImageUpload(file);
      editor.chain().focus().setImage({ src: url }).run();
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setIsOpen(false);
  };

  const selectCommand = useCallback(
    (index: number) => {
      const command = filteredCommands[index];
      if (command) {
        // Delete the slash command text
        const { from } = editor.state.selection;
        const slashPos = from - query.length - 1;
        editor.chain().focus().deleteRange({ from: slashPos, to: from }).run();
        executeCommand(command.id);
        setIsOpen(false);
        setQuery("");
      }
    },
    [editor, filteredCommands, query, executeCommand]
  );

  const menuShown = isOpen && filteredCommands.length > 0;
  // The menu's keys while it shows. They're handled in the capture phase, before the editor
  // sees them, and stopped there, so Enter picks a command instead of splitting the line.
  useHotkeys(
    [
      {
        hotkey: "ArrowDown",
        callback: () => setSelectedIndex((prev) => (prev + 1) % filteredCommands.length),
        options: { meta: { name: "Next command" } },
      },
      {
        hotkey: "ArrowUp",
        callback: () => setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length),
        options: { meta: { name: "Previous command" } },
      },
      {
        hotkey: "Enter",
        callback: () => selectCommand(selectedIndex),
        options: { meta: { name: "Run command" } },
      },
      {
        hotkey: "Escape",
        callback: () => {
          setIsOpen(false);
          setQuery("");
        },
        options: { meta: { name: "Close commands" } },
      },
    ],
    // Focus is in the editor, a text field, while the menu is used.
    { enabled: menuShown, capture: true, ignoreInputs: false },
  );

  // Watch for "/" character typed
  useEffect(() => {
    const handleUpdate = () => {
      const { state } = editor;
      const { from } = state.selection;
      const text = state.doc.textBetween(Math.max(0, from - 50), from, "\n");
      
      // Find the last "/" and get the query after it
      const slashIndex = text.lastIndexOf("/");
      
      if (slashIndex !== -1) {
        const queryText = text.slice(slashIndex + 1);
        
        // Check if we're at the start of a line or after a space
        const beforeSlash = slashIndex > 0 ? text[slashIndex - 1] : "\n";
        if (beforeSlash === "\n" || beforeSlash === " " || slashIndex === 0) {
          setQuery(queryText);
          setIsOpen(true);
          setSelectedIndex(0);

          // Get cursor position for menu placement
          setPosition(placeMenu(editor.view.coordsAtPos(from)));
          return;
        }
      }
      
      if (isOpen) {
        setIsOpen(false);
        setQuery("");
      }
    };

    editor.on("update", handleUpdate);
    editor.on("selectionUpdate", handleUpdate);
    
    return () => {
      editor.off("update", handleUpdate);
      editor.off("selectionUpdate", handleUpdate);
    };
  }, [editor, isOpen]);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery("");
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  if (!isOpen || filteredCommands.length === 0) return null;

  return (
    <>
      <div
        ref={menuRef}
        className="fixed z-50 w-72 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-1 shadow-lg"
        style={position}
      >
        {filteredCommands.map((command, index) => (
          <button
            key={command.id}
            // Arrow keys can move past the visible part of the list.
            ref={index === selectedIndex ? scrollToCommand : undefined}
            type="button"
            onClick={() => selectCommand(index)}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors",
              index === selectedIndex
                ? "bg-accent text-accent-foreground"
                : "hover:bg-accent/50"
            )}
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground">
              {command.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{command.title}</span>
              <span className="block text-xs text-muted-foreground">{command.description}</span>
            </span>
          </button>
        ))}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageChange}
        className="hidden"
      />
    </>
  );
}

function scrollToCommand(button: HTMLButtonElement | null) {
  button?.scrollIntoView?.({ block: "nearest" });
}

const MENU = { width: 288, maxHeight: 320, gap: 8 };
// The floating navigation covers this much of the bottom of a phone screen.
const PHONE_NAV_HEIGHT = 88;

// Keep the menu on screen: below the caret, or above it when there is more room there.
function placeMenu(caret: { top: number; bottom: number; left: number }): CSSProperties {
  const visible = window.visualViewport;
  const screenBottom = visible ? visible.offsetTop + visible.height : window.innerHeight;
  const above = caret.top - MENU.gap * 2;
  const below = screenBottom - caret.bottom - MENU.gap * 2 - (window.innerWidth < 768 ? PHONE_NAV_HEIGHT : 0);
  const left = Math.max(MENU.gap, Math.min(caret.left, window.innerWidth - MENU.width - MENU.gap));
  return below >= MENU.maxHeight || below >= above
    ? { left, top: caret.bottom + MENU.gap, maxHeight: Math.min(MENU.maxHeight, below) }
    : { left, bottom: window.innerHeight - caret.top + MENU.gap, maxHeight: Math.min(MENU.maxHeight, above) };
}
