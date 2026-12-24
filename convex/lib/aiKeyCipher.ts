import type { AiProvider } from "./aiModels";

async function cipherKey(secret: string, usage: "encrypt" | "decrypt") {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return await crypto.subtle.importKey("raw", digest, "AES-GCM", false, [usage]);
}

// Ties the encrypted key to its owner, so it can't be read from another account's row.
function owner(userId: string, provider: AiProvider) {
  return new TextEncoder().encode(`${userId}:${provider}`);
}

export async function encryptKey(secret: string, userId: string, provider: AiProvider, apiKey: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: owner(userId, provider) },
    await cipherKey(secret, "encrypt"),
    new TextEncoder().encode(apiKey),
  );
  return { ciphertext, iv: iv.buffer };
}

export async function decryptKey(
  secret: string,
  userId: string,
  provider: AiProvider,
  { ciphertext, iv }: { ciphertext: ArrayBuffer; iv: ArrayBuffer },
): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: owner(userId, provider) },
    await cipherKey(secret, "decrypt"),
    ciphertext,
  );
  return new TextDecoder().decode(plain);
}
