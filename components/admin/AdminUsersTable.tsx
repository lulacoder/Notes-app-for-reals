"use client";

import { format } from "date-fns";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AdminUser, AdminUserActionHandlers } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { AdminTableScroller } from "./AdminTableScroller";
import {
  AdminUserAvatar,
  AdminUserEmail,
  AdminUserLabels,
  AdminUserRoleBadge,
  AdminUserStatusBadge,
} from "./AdminUserIdentity";
import { AdminUserMenu } from "./AdminUserMenu";

// Columns that stay put while the table scrolls sideways. Each shades the side where content slides under it.
const FROZEN_LEFT =
  "sticky left-0 z-1 bg-inherit after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-3 after:bg-linear-to-r after:from-black/6 after:to-transparent after:opacity-0 after:transition-opacity group-data-more-left/scroller:after:opacity-100 dark:after:from-black/45";
const FROZEN_RIGHT =
  "sticky right-0 z-1 bg-inherit before:pointer-events-none before:absolute before:inset-y-0 before:right-full before:w-4 before:bg-linear-to-l before:from-black/6 before:to-transparent before:opacity-0 before:transition-opacity group-data-more-right/scroller:before:opacity-100 dark:before:from-black/45";

interface AdminUsersTableProps {
  users: AdminUser[] | undefined;
  totalCount: number;
  selectedUserId: string | null;
  currentUserId: string;
  onSelect: (id: string) => void;
  onResetFilters: () => void;
  actions: AdminUserActionHandlers;
}

export function AdminUsersTable({
  users,
  totalCount,
  selectedUserId,
  currentUserId,
  onSelect,
  onResetFilters,
  actions,
}: AdminUsersTableProps) {
  if (users === undefined) {
    return (
      <div className="space-y-5 p-5" role="status" aria-label="Loading accounts">
        <span className="sr-only">Loading accounts...</span>
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex animate-pulse items-center gap-3 motion-reduce:animate-none">
            <div className="size-9 rounded-full bg-muted" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-1/3 rounded bg-muted" />
              <div className="h-3 w-1/2 rounded bg-muted" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (users.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <Users className="mx-auto mb-3 size-7 text-muted-foreground" aria-hidden="true" />
        <h2 className="text-sm font-medium">{totalCount === 0 ? "No accounts yet" : "No matching accounts"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {totalCount === 0 ? "Create an account to get started." : "Try a different name, email, or filter."}
        </p>
        {totalCount > 0 && (
          <Button variant="outline" size="sm" className="mt-4" onClick={onResetFilters}>
            Reset filters
          </Button>
        )}
      </div>
    );
  }

  return (
    <AdminTableScroller label="User accounts table">
      <table className="w-full min-w-[34.25rem] table-fixed sm:min-w-[37.25rem] border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">User accounts. Choose an account to view its details.</caption>
        <thead className="bg-card lg:sticky lg:top-0 lg:z-2">
          <tr className="bg-card text-xs text-muted-foreground *:border-b">
            <td className={cn("w-[3.625rem] sm:w-16", FROZEN_LEFT)} />
            <th scope="col" className="py-3 pr-2 font-medium">
              Account
            </th>
            <th scope="col" className="w-29 px-2 py-3 font-medium sm:w-32 sm:px-3">
              Status
            </th>
            <th scope="col" className="w-17 px-2 py-3 font-medium sm:w-20 sm:px-3">
              Role
            </th>
            <th scope="col" className="w-25 px-2 py-3 font-medium sm:w-28 sm:px-3 lg:max-xl:hidden">
              Joined
            </th>
            <th scope="col" className={cn("w-12 sm:w-22", FROZEN_RIGHT)}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="*:*:border-b *:*:border-border/60 *:last:*:border-b-0">
          {users.map((user) => {
            const selected = user.id === selectedUserId;
            return (
              <tr
                key={user.id}
                // Frozen cells inherit this color, so it has to be opaque.
                className={cn(
                  "transition-colors",
                  selected
                    ? "bg-[color-mix(in_oklab,var(--primary)_7%,var(--card))]"
                    : "bg-card hover:bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))]",
                )}
              >
                {/* Pointer shortcut only: the account button in the next cell does the same for everyone else. */}
                <td
                  aria-hidden="true"
                  onClick={() => onSelect(user.id)}
                  className={cn("cursor-pointer py-3.5 pl-4", FROZEN_LEFT)}
                >
                  {selected && <span className="absolute bottom-3 left-0 top-3 w-0.5 rounded-r bg-primary" />}
                  <AdminUserAvatar user={user} className="size-8 sm:size-9" />
                </td>
                <td>
                  <button
                    type="button"
                    aria-label={`View account for ${user.name}`}
                    aria-pressed={selected}
                    aria-controls="admin-user-details"
                    onClick={() => onSelect(user.id)}
                    className="block w-full rounded-sm py-3.5 pr-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <span className="block font-medium wrap-anywhere">{user.name}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground wrap-anywhere">
                      <AdminUserEmail email={user.email} />
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2">
                      <AdminUserLabels user={user} currentUserId={currentUserId} />
                    </span>
                  </button>
                </td>
                <td className="px-2 py-3.5 sm:px-3">
                  <AdminUserStatusBadge user={user} />
                </td>
                <td className="px-2 py-3.5 sm:px-3">
                  <AdminUserRoleBadge user={user} />
                </td>
                <td className="whitespace-nowrap px-2 py-3.5 text-xs text-muted-foreground sm:px-3 lg:max-xl:hidden">
                  {user.createdAt ? format(user.createdAt, "MMM d, yyyy") : "—"}
                </td>
                <td className={cn("text-center sm:px-3 sm:text-right", FROZEN_RIGHT)}>
                  <AdminUserMenu user={user} currentUserId={currentUserId} actions={actions} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </AdminTableScroller>
  );
}
