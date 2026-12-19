"use client";

import { useState, type ReactNode } from "react";

import { useQuery, useMutation } from "convex/react";
import { Check, Plus, Tag, Trash2, Pencil } from "lucide-react";

import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { DialogHotkeysScope } from "@/components/DialogHotkeysScope";
import { EditTagDialog } from "@/components/EditTagDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast-notification";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { tagColorProps } from "@/lib/tag-color";
import { cn } from "@/lib/utils";

const TAG_COLORS = [
  { name: "Red", value: "bg-red-500" },
  { name: "Orange", value: "bg-orange-500" },
  { name: "Amber", value: "bg-amber-500" },
  { name: "Yellow", value: "bg-yellow-500" },
  { name: "Lime", value: "bg-lime-500" },
  { name: "Green", value: "bg-green-500" },
  { name: "Emerald", value: "bg-emerald-500" },
  { name: "Teal", value: "bg-teal-500" },
  { name: "Cyan", value: "bg-cyan-500" },
  { name: "Sky", value: "bg-sky-500" },
  { name: "Blue", value: "bg-blue-500" },
  { name: "Indigo", value: "bg-indigo-500" },
  { name: "Violet", value: "bg-violet-500" },
  { name: "Purple", value: "bg-purple-500" },
  { name: "Fuchsia", value: "bg-fuchsia-500" },
  { name: "Pink", value: "bg-pink-500" },
];

export function TagDot({ color }: { color: string }) {
  const { className, style } = tagColorProps(color);
  return <span aria-hidden="true" style={style} className={cn("size-2 shrink-0 rounded-full", className)} />;
}

// Tag filter for sidebar
interface TagFilterProps {
  selectedTagId: Id<"tags"> | null;
  onSelectTag: (tagId: Id<"tags"> | null) => void;
  tags?: Array<{
    _id: Id<"tags">;
    name: string;
    color: string;
  }>;
}

export function TagFilter({ selectedTagId, onSelectTag, tags: providedTags }: TagFilterProps) {
  const queriedTags = useQuery(api.tags.listTags, providedTags ? "skip" : undefined) || [];
  const tags = providedTags ?? queriedTags;

  if (tags.length === 0) return null;

  return (
    // The fades only cover the gutters, so they show when chips run off that side.
    <div
      role="group"
      aria-label="Filter by tag"
      className="flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 py-0.5 [scrollbar-width:none] [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1.5rem),transparent)] md:max-h-28 md:flex-wrap md:overflow-x-hidden md:overflow-y-auto md:px-2 md:[mask-image:none]"
    >
      <TagChip selected={selectedTagId === null} onClick={() => onSelectTag(null)}>
        All
      </TagChip>
      {tags.map((tag) => {
        const selected = selectedTagId === tag._id;
        return (
          <TagChip key={tag._id} selected={selected} onClick={() => onSelectTag(selected ? null : tag._id)}>
            <TagDot color={tag.color} />
            {tag.name}
          </TagChip>
        );
      })}
    </div>
  );
}

interface TagChipProps {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}

function TagChip({ selected, onClick, children }: TagChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors md:h-6 md:max-w-full md:px-2 md:text-xs",
        selected ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

// Simple tag assigner for NoteEditor toolbar
interface TagAssignerProps {
  disabled?: boolean;
  selectedTagIds: Id<"tags">[];
  onUpdateTags: (tagIds: Id<"tags">[]) => Promise<void>;
  /** Control the menu, such as from a shortcut. Uncontrolled when omitted. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Shown after "Manage tags" in the button's tooltip. */
  shortcutLabel?: string;
}

export function TagAssigner({
  selectedTagIds,
  onUpdateTags,
  disabled = false,
  open,
  onOpenChange,
  shortcutLabel,
}: TagAssignerProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = open ?? uncontrolledOpen;
  function setIsOpen(value: boolean) {
    setUncontrolledOpen(value);
    onOpenChange?.(value);
  }
  const [editingTag, setEditingTag] = useState<Doc<"tags"> | null>(null);
  const [deletingTag, setDeletingTag] = useState<Doc<"tags"> | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [selectedColor, setSelectedColor] = useState(TAG_COLORS[10].value);

  const tags = useQuery(api.tags.listTags) || [];
  const createTag = useMutation(api.tags.createTag);
  const deleteTag = useMutation(api.tags.deleteTag);
  const { error: showError } = useToast();

  async function handleDeleteTag() {
    if (!deletingTag || deleting) return;
    setDeleting(true);
    try {
      await deleteTag({ id: deletingTag._id });
      setDeletingTag(null);
    } catch (cause) {
      console.error("Failed to delete tag:", cause);
      showError("Could not delete tag", cause instanceof Error ? cause.message : "Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  const handleToggleTag = async (tagId: Id<"tags">) => {
    if (disabled) return;
    try {
      await onUpdateTags(
        selectedTagIds.includes(tagId) ? selectedTagIds.filter((id) => id !== tagId) : [...selectedTagIds, tagId],
      );
    } catch (cause) {
      console.error("Failed to update tags:", cause);
      showError("Could not update tags", "Please try again.");
    }
  };

  const handleCreateTag = async () => {
    if (disabled || !newTagName.trim()) return;
    let tagId: Id<"tags">;
    try {
      tagId = await createTag({
        name: newTagName.trim(),
        color: selectedColor,
      });
      setNewTagName("");
    } catch (cause) {
      console.error("Failed to create tag:", cause);
      showError("Could not create tag", "Please try again.");
      return;
    }
    try {
      await onUpdateTags([...selectedTagIds, tagId]);
    } catch (cause) {
      console.error("Failed to assign new tag:", cause);
      showError("Tag created, but could not be added", "Try adding it again.");
    }
  };

  return (
    <>
      <Popover open={isOpen && !disabled} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="size-9 p-0 text-muted-foreground md:size-8"
            title={shortcutLabel ? `Manage tags (${shortcutLabel})` : "Manage tags"}
            aria-label="Manage tags"
            disabled={disabled}
          >
            <Tag className="h-4 w-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto p-3"
          align="end"
          collisionPadding={12}
        >
          <div className="space-y-3">
            <div className="text-xs font-medium text-muted-foreground">Tags</div>
            {tags.length > 0 ? (
              <div className="-mx-1">
                {tags.map((tag) => {
                  const selected = selectedTagIds.includes(tag._id);
                  return (
                    <div key={tag._id} className="flex items-center">
                      <button
                        type="button"
                        className={cn(
                          "flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent disabled:opacity-50",
                          selected && "font-medium",
                        )}
                        aria-pressed={selected}
                        disabled={disabled}
                        onClick={() => handleToggleTag(tag._id)}
                      >
                        <TagDot color={tag.color} />
                        <span className="min-w-0 flex-1 wrap-anywhere">{tag.name}</span>
                        {selected && <Check className="size-4 shrink-0 text-primary" />}
                      </button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-9 text-muted-foreground"
                        aria-label={`Edit ${tag.name}`}
                        disabled={disabled}
                        onClick={() => {
                          setIsOpen(false);
                          setEditingTag(tag);
                        }}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-9 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${tag.name}`}
                        disabled={disabled}
                        onClick={() => {
                          setIsOpen(false);
                          setDeletingTag(tag);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No tags yet</p>
            )}

            {/* Create new tag */}
            <div className="space-y-2 pt-3 border-t">
              <div className="flex gap-2">
                <Input
                  placeholder="New tag"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCreateTag()}
                />
                <Button size="icon" aria-label="Create tag" onClick={handleCreateTag} disabled={!newTagName.trim()}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid grid-cols-8">
                {TAG_COLORS.map((color) => (
                  <button
                    key={color.value}
                    type="button"
                    aria-label={`${color.name} for new tag`}
                    aria-pressed={selectedColor === color.value}
                    className="flex h-9 items-center justify-center rounded-lg"
                    onClick={() => setSelectedColor(color.value)}
                    title={color.name}
                  >
                    <span
                      className={cn(
                        "size-6 rounded-full",
                        color.value,
                        selectedColor === color.value && "ring-2 ring-ring ring-offset-2 ring-offset-popover",
                      )}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      {editingTag && (
        <EditTagDialog key={editingTag._id} tag={editingTag} colors={TAG_COLORS} onClose={() => setEditingTag(null)} />
      )}
      <AlertDialog
        open={deletingTag !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeletingTag(null);
        }}
      >
        <AlertDialogContent>
          <DialogHotkeysScope name="delete-tag">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete tag?</AlertDialogTitle>
              <AlertDialogDescription>
                Delete &quot;{deletingTag?.name}&quot;? It will be removed from all notes, canvases, and cards.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                disabled={deleting}
                onClick={(event) => {
                  event.preventDefault();
                  void handleDeleteTag();
                }}
              >
                {deleting ? "Deleting..." : "Delete tag"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </DialogHotkeysScope>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
