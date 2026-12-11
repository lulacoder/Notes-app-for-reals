import { CLIENT_IP_HEADER, isAuthAttempt, PROXY_SECRET_HEADER } from "@/lib/auth-rate-limit";
import { handler } from "@/lib/auth-server";

export const { GET } = handler;

export async function POST(request: Request) {
  if (!isAuthAttempt(request)) return handler.POST(request);

  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(PROXY_SECRET_HEADER);
  const secret = process.env.AUTH_PROXY_SECRET;
  const ip = process.env.VERCEL === "1" ? headers.get("x-vercel-forwarded-for") : null;
  if (secret && ip) {
    headers.set(PROXY_SECRET_HEADER, secret);
    headers.set(CLIENT_IP_HEADER, ip);
  }
  // Next.js passes a Proxy here, which the Request constructor cannot copy.
  return handler.POST(new Request(request.url, { method: "POST", headers, body: await request.arrayBuffer() }));
}
