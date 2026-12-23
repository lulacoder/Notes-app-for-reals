import { constantTimeEqual } from "better-auth/crypto";
import { scrypt } from "hash-wasm";

// Better Auth's default falls back to scrypt in plain JavaScript here, which takes about 15 seconds
// on Convex's runtime and can't finish within a mutation's one second. WebAssembly takes a fraction
// of a second. The parameters and "salt:key" format match Better Auth's, so existing passwords work.
function deriveKey(password: string, salt: string): Promise<string> {
  return scrypt({
    password: password.normalize("NFKC"),
    salt,
    costFactor: 16384,
    blockSize: 16,
    parallelism: 1,
    hashLength: 64,
    outputType: "hex",
  });
}

export async function hashPassword(password: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${salt}:${await deriveKey(password, salt)}`;
}

export async function verifyPassword({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  const [salt, key] = hash.split(":");
  if (!salt || !key) throw new Error("Invalid password hash");
  return constantTimeEqual(await deriveKey(password, salt), key);
}
