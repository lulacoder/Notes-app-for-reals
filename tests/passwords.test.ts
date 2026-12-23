import { hashPassword as defaultHash, verifyPassword as defaultVerify } from "better-auth/crypto";
import { expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../convex/lib/passwords";

// Composed and decomposed forms of the same accented password must match.
const PASSWORD = "Caf\u00e9 password 123";
const DECOMPOSED = "Cafe\u0301 password 123";

it("accepts passwords saved by Better Auth's default hashing", async () => {
  const hash = await defaultHash(PASSWORD);
  expect(await verifyPassword({ hash, password: PASSWORD })).toBe(true);
  expect(await verifyPassword({ hash, password: DECOMPOSED })).toBe(true);
  expect(await verifyPassword({ hash, password: `${PASSWORD}!` })).toBe(false);
});

it("saves passwords that Better Auth's default hashing accepts", async () => {
  const hash = await hashPassword(PASSWORD);
  expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
  expect(await hashPassword(PASSWORD)).not.toBe(hash);
  expect(await defaultVerify({ hash, password: PASSWORD })).toBe(true);
  expect(await defaultVerify({ hash, password: `${PASSWORD}!` })).toBe(false);
});

it("rejects a malformed stored hash", async () => {
  await expect(verifyPassword({ hash: "not-a-hash", password: PASSWORD })).rejects.toThrow("Invalid password hash");
});
