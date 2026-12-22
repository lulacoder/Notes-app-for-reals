import { io } from "next/cache";
import { convexBetterAuthNextJs } from "@convex-dev/better-auth/nextjs";

const bridge = convexBetterAuthNextJs({
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
  convexSiteUrl: process.env.NEXT_PUBLIC_CONVEX_SITE_URL!,
  // Use the JWT cookie Better Auth already set instead of requesting a token for every page.
  // Convex still verifies the token, and getActiveIdentity still checks the live session.
  jwtCache: {
    enabled: true,
    // Replace tokens a minute before they expire, not up to a minute after.
    expirationToleranceSeconds: -60,
    // The bridge retries with a fresh token only when this is false, even for auth errors.
    // tests/auth-token-cache.test.ts fails if an update changes that.
    isAuthError: () => false,
  },
});

// Checking the JWT's expiry reads the clock, which Next.js rejects while it prerenders a prefetch.
// io() leaves these calls to the real request, and does nothing inside "use cache".
function afterIo<Args extends unknown[], Result>(call: (...args: Args) => Promise<Result>) {
  return async (...args: Args): Promise<Result> => {
    await io();
    return call(...args);
  };
}

export const { handler } = bridge;
export const preloadAuthQuery = afterIo(bridge.preloadAuthQuery);
export const isAuthenticated = afterIo(bridge.isAuthenticated);
export const getToken = afterIo(bridge.getToken);
export const fetchAuthQuery = afterIo(bridge.fetchAuthQuery);
export const fetchAuthMutation = afterIo(bridge.fetchAuthMutation);
export const fetchAuthAction = afterIo(bridge.fetchAuthAction);
