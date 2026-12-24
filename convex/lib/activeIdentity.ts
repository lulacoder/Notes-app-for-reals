import { authComponent } from "../auth";
import type { MutationCtx, QueryCtx } from "../_generated/server";

// JWTs can outlive a revoked session. Check the live account before reading or writing data.
export async function getActiveIdentity(ctx: QueryCtx | MutationCtx) {
  const user = await authComponent.safeGetAuthUser(ctx);
  return user && !user.banned ? { subject: user._id } : null;
}

/** Whether an account still exists and isn't banned. For work that runs later, without the user's session. */
export async function isActiveUser(ctx: QueryCtx | MutationCtx, userId: string): Promise<boolean> {
  const user = await authComponent.getAnyUserById(ctx, userId);
  return user !== null && !user.banned;
}
