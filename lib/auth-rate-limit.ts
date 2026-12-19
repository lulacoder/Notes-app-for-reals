export const PROXY_SECRET_HEADER = "x-noteworthy-auth-proxy";
export const CLIENT_IP_HEADER = "x-noteworthy-client-ip";

export function isAuthAttempt(request: Request) {
  return (
    request.method === "POST" &&
    /^\/api\/auth\/(?:sign-in\/(?:email|social)|sign-up\/email)\/*$/.test(new URL(request.url).pathname)
  );
}
