import { describe, expect, it } from "vitest";
import { trajectoryLooksHuman, issueChallenge } from "@/lib/human-check";

describe("human check trajectory", () => {
  const linear = Array.from({ length: 20 }, (_, i) => ({ x: (i / 19) * 0.6, t: i * 50 }));
  const human = Array.from({ length: 30 }, (_, i) => {
    const u = i / 29;
    return { x: u * u * (3 - 2 * u) * 0.6, t: Math.round(i * 35 + (i % 3) * 7) };
  });
  it("accepts an eased, human-like drag", () => {
    expect(trajectoryLooksHuman(human, 0.6)).toBe(true);
  });
  it("rejects a perfectly linear drag", () => {
    expect(trajectoryLooksHuman(linear, 0.6)).toBe(false);
  });
  it("rejects an instant drag", () => {
    expect(trajectoryLooksHuman(linear.map((p) => ({ ...p, t: p.t / 100 })), 0.6)).toBe(false);
  });
});

describe("human check signing key", () => {
  it("issues a challenge from JWT_SECRET alone (no 503 on a fresh deploy)", () => {
    const prevH = process.env.HUMAN_CHALLENGE_SECRET;
    const prevJ = process.env.JWT_SECRET;
    delete process.env.HUMAN_CHALLENGE_SECRET;
    process.env.JWT_SECRET = "x".repeat(40);
    try {
      const c = issueChallenge();
      expect(c.challenge.split(".")).toHaveLength(2);
    } finally {
      if (prevH === undefined) delete process.env.HUMAN_CHALLENGE_SECRET;
      else process.env.HUMAN_CHALLENGE_SECRET = prevH;
      if (prevJ === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevJ;
    }
  });
  it("fails closed when no secret exists at all", () => {
    const prevH = process.env.HUMAN_CHALLENGE_SECRET;
    const prevJ = process.env.JWT_SECRET;
    delete process.env.HUMAN_CHALLENGE_SECRET;
    delete process.env.JWT_SECRET;
    try {
      expect(() => issueChallenge()).toThrow();
    } finally {
      if (prevH !== undefined) process.env.HUMAN_CHALLENGE_SECRET = prevH;
      if (prevJ !== undefined) process.env.JWT_SECRET = prevJ;
    }
  });
});
