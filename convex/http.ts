import { betterAuth } from "better-auth";
import { constantTimeEqual } from "better-auth/crypto";
import { httpRouter } from "convex/server";
import { CLIENT_IP_HEADER, isAuthAttempt, PROXY_SECRET_HEADER } from "../lib/auth-rate-limit";
import { authComponent, createAuthOptions } from "./auth";

const http = httpRouter();
authComponent.registerRoutes(http, (ctx) => {
  const options = createAuthOptions(ctx);
  // Keep the existing Better Auth defaults for session reads and other endpoints.
  const auth = betterAuth({ ...options, rateLimit: undefined });
  return {
    ...auth,
    async handler(request) {
      if (!isAuthAttempt(request)) return auth.handler(request);

      // Only the Next.js proxy can attest to Vercel's visitor IP. Other callers
      // share Better Auth's per-path fallback quota, including local development.
      // eslint-disable-next-line @convex-dev/no-process-env
      const secret = process.env.AUTH_PROXY_SECRET;
      const headers = new Headers(request.headers);
      const credential = headers.get(PROXY_SECRET_HEADER);
      headers.delete(PROXY_SECRET_HEADER);
      if (!secret || !credential || !constantTimeEqual(secret, credential)) headers.delete(CLIENT_IP_HEADER);
      const limitedAuth = betterAuth({
        ...options,
        advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
      });
      return limitedAuth.handler(
        new Request(request.url, { method: "POST", headers, body: await request.arrayBuffer() }),
      );
    },
  };
});

export default http;
