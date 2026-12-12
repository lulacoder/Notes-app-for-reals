"use client";

import { createDocument, useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import Typography from "@tiptap/extension-typography";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { common, createLowlight } from "lowlight";
import { useEffect, forwardRef, useImperativeHandle, useState, type ReactNode } from "react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { EditorToolbar } from "./EditorToolbar";
import { LinkPopover } from "./LinkPopover";
import { SelectionMenu } from "./SelectionMenu";
import { SlashCommandMenu } from "./SlashCommand";
import { cn } from "@/lib/utils";
import { stripHtmlToText } from "@/lib/html-utils";
import { appHotkeys } from "@/lib/hotkeys";

const lowlight = createLowlight(common);

interface RichTextEditorProps {
  content: string;
  onChange?: (content: string) => void;
  onImageUpload?: (file: File) => Promise<string>;
  onCreateTask?: (selection: string) => void;
  placeholder?: string;
  editable?: boolean;
  /** Shown above the text and scrolls with it, such as the note's title. */
  header?: ReactNode;
  /** Shown beside the toolbar, which stays in place while the note scrolls. */
  actions?: ReactNode;
}

export interface RichTextEditorRef {
  getHTML: () => string;
  getJSON: () => object;
  getText: () => string;
  focus: () => void;
  clear: () => void;
}

export const RichTextEditor = forwardRef<RichTextEditorRef, RichTextEditorProps>(
  function RichTextEditor(
    {
      content,
      onChange,
      onImageUpload,
      onCreateTask,
      placeholder = "Start writing, or press / for commands",
      editable = true,
      header,
      actions,
    },
    ref
  ) {
    const editor = useEditor({
      immediatelyRender: false, // Disable SSR rendering to prevent hydration errors
      extensions: [
        StarterKit.configure({
          codeBlock: false, // We use CodeBlockLowlight instead
          link: false,
          underline: false,
          heading: {
            levels: [1, 2, 3],
          },
        }),
        Placeholder.configure({
          placeholder: ({ node }) => node.type.name === "heading" ? `Heading ${node.attrs.level}` : placeholder,
          emptyEditorClass: "is-editor-empty",
        }),
        Image.configure({
          allowBase64: true,
        }),
        Link.configure({
          openOnClick: false,
        }),
        Underline,
        Typography,
        Table.configure({ resizable: true }),
        TableRow,
        TableHeader,
        TableCell,
        TaskList,
        TaskItem.configure({ nested: true }),
        CodeBlockLowlight.configure({ lowlight }),
      ],
      content: content || "",
      editable,
      editorProps: {
        attributes: {
          // globals.css styles the text. The caret shows focus, so a focus ring here would only
          // leave a stray line across the page.
          class: "note-column flex-1 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] focus-visible:ring-0! md:pb-[30vh]",
        },
        handleDrop: (view, event, _slice, moved) => {
          if (!moved && event.dataTransfer?.files?.length && onImageUpload) {
            const file = event.dataTransfer.files[0];
            if (file.type.startsWith("image/")) {
              event.preventDefault();
              onImageUpload(file).then((url) => {
                const { tr } = view.state;
                const pos = view.posAtCoords({ left: event.clientX, top: event.clientY });
                if (pos) {
                  const node = view.state.schema.nodes.image.create({ src: url });
                  view.dispatch(tr.insert(pos.pos, node));
                }
              });
              return true;
            }
          }
          return false;
        },
        handlePaste: (view, event) => {
          const items = event.clipboardData?.items;
          if (items && onImageUpload) {
            for (const item of items) {
              if (item.type.startsWith("image/")) {
                event.preventDefault();
                const file = item.getAsFile();
                if (file) {
                  onImageUpload(file).then((url) => {
                    const { tr, selection } = view.state;
                    const node = view.state.schema.nodes.image.create({ src: url });
                    view.dispatch(tr.insert(selection.from, node));
                  });
                }
                return true;
              }
            }
          }
          return false;
        },
      },
      onUpdate: ({ editor }) => {
        onChange?.(editor.getHTML());
      },
    });

    useEffect(() => {
      if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
    }, [editor, editable]);

    // Mounts after the editor loads, so it's kept in state for the hotkey's target.
    const [contentElement, setContentElement] = useState<HTMLDivElement | null>(null);
    // Only while typing in the note, where the selection or the caret's line is the task.
    useHotkey(
      appHotkeys["note.createTask"],
      () => {
        if (!editor || !onCreateTask) return;
        const { selection, doc } = editor.state;
        const text = selection.empty
          ? selection.$from.parent.textContent
          : doc.textBetween(selection.from, selection.to, " ");
        onCreateTask(text.trim());
      },
      { target: contentElement, enabled: editable && !!onCreateTask },
    );

    // Update content when prop changes (e.g., switching notes)
    useEffect(() => {
      if (!editor || content === editor.getHTML()) return;
      // Notes saved by earlier versions of the editor can differ only in their markup. Replacing
      // the same text would leave an undo step that does nothing.
      if (createDocument(content || "", editor.schema).eq(editor.state.doc)) return;
      editor.commands.setContent(content || "", { emitUpdate: false });
    }, [content, editor]);

    // Expose methods via ref
    useImperativeHandle(ref, () => ({
      getHTML: () => editor?.getHTML() || "",
      getJSON: () => editor?.getJSON() || {},
      getText: () => editor?.getText() || "",
      focus: () => editor?.commands.focus(),
      clear: () => editor?.commands.clearContent(),
    }));

    const [editingLink, setEditingLink] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    return (
      <div className="flex h-full min-h-0 flex-col">
        {(editable || actions) && (
          <div
            className={cn(
              "flex shrink-0 flex-col-reverse border-b bg-background transition-colors md:px-2 lg:h-12 lg:flex-row lg:items-center lg:justify-between lg:gap-2",
              !scrolled && "border-transparent",
            )}
          >
            <div className="flex min-h-11 min-w-0 items-center md:min-h-10">
              {editor && (
                <EditorToolbar editor={editor} disabled={!editable} onEditLink={() => setEditingLink(true)} onImageUpload={onImageUpload} />
              )}
            </div>
            {actions}
          </div>
        )}

        <div
          className="flex min-h-0 flex-1 flex-col overflow-y-auto"
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
        >
          {header && <div className="note-column shrink-0">{header}</div>}
          {editor ? (
            <div ref={setContentElement} className="relative flex flex-1 shrink-0 flex-col">
              <EditorContent editor={editor} className="flex flex-1 flex-col" />
              {editable && (
                <>
                  <SelectionMenu editor={editor} onEditLink={() => setEditingLink(true)} onCreateTask={onCreateTask} />
                  <SlashCommandMenu editor={editor} onImageUpload={onImageUpload} />
                  <LinkPopover editor={editor} open={editingLink} onOpenChange={setEditingLink} />
                </>
              )}
            </div>
          ) : (
            <div aria-busy="true" className="note-column whitespace-pre-wrap wrap-anywhere">
              <span className="sr-only">Loading editor</span>
              <div>{stripHtmlToText(content) || placeholder}</div>
            </div>
          )}
        </div>
      </div>
    );
  }
);
