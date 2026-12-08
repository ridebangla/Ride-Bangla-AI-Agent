import type { DurableLimit } from "@/lib/durable-rate-limit";

/** 5 wrong codes / 15 min locks the account's second-factor gate for 15 min. */
export const TWO_FACTOR_DURABLE_LIMIT: DurableLimit = {
  max: 5,
  windowMs: 15 * 60 * 1000,
  lockoutMs: 15 * 60 * 1000,
};

export function twoFactorDurableKey(adminId: string): string {
  return `2fa:${adminId}`;
}
