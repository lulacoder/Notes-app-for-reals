"use client";

import { useRef } from "react";
import { Search, X } from "lucide-react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { KanbanDropdown } from "@/components/kanban/KanbanDropdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminRoleFilter, AdminUserSort } from "@/lib/admin";
import { appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";

interface AdminUserFiltersProps {
  search: string;
  role: AdminRoleFilter;
  sort: AdminUserSort;
  onSearchChange: (value: string) => void;
  onRoleChange: (value: AdminRoleFilter) => void;
  onSortChange: (value: AdminUserSort) => void;
}

const FILTERS: { value: AdminRoleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "admin", label: "Admins" },
  { value: "active", label: "Active" },
  { value: "banned", label: "Suspended" },
];

export function AdminUserFilters({
  search,
  role,
  sort,
  onSearchChange,
  onRoleChange,
  onSortChange,
}: AdminUserFiltersProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  useHotkey(appHotkeys["admin.search"], () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  });

  return (
    <div className="flex flex-wrap items-center gap-3 border-b p-4">
      <div className="relative min-w-40 flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          ref={searchRef}
          aria-label="Search users by name or email"
          placeholder="Search users..."
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className={cn("bg-background pl-9 shadow-none", search && "pr-9")}
        />
        {search && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute right-0.5 top-0.5 max-sm:right-0 max-sm:top-0 max-sm:size-9"
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
          >
            <X className="size-3.5" />
          </Button>
        )}
      </div>
      <div className="xl:order-last">
        <KanbanDropdown
          label="Sort users"
          value={sort}
          onChange={(value) => {
            if (value === "newest" || value === "oldest" || value === "name" || value === "email") onSortChange(value);
          }}
          options={[
            { value: "newest", label: "Newest first" },
            { value: "oldest", label: "Oldest first" },
            { value: "name", label: "Name (A–Z)" },
            { value: "email", label: "Email (A–Z)" },
          ]}
        />
      </div>
      <div className="order-last flex w-full gap-1 xl:order-none xl:w-auto" role="group" aria-label="Filter users">
        {FILTERS.map((filter) => (
          <Button
            key={filter.value}
            variant="ghost"
            size="sm"
            aria-pressed={role === filter.value}
            onClick={() => onRoleChange(filter.value)}
            className={cn(
              "flex-1 text-xs max-sm:h-10 max-sm:px-1 sm:flex-none sm:px-4",
              role === filter.value
                ? "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                : "text-muted-foreground",
            )}
          >
            {filter.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
