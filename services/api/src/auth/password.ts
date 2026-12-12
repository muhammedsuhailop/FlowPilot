import { hash, verify } from "@node-rs/argon2";

// OWASP Password Storage Cheat Sheet baseline for Argon2id (the library default algorithm):
// 19 MiB memory, 2 iterations, 1 lane. Tests assert the `$argon2id$` prefix.
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    // A malformed stored hash must fail closed, never throw a 500 that hints at account state.
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Burn the same Argon2 cost when the account does not exist (or has no password yet), so login
 * response time does not reveal which emails are registered.
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword("flowpilot-timing-equalizer-not-a-real-password");
  await verifyPassword(await dummyHash, password);
  return false;
}
