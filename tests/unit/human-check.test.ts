import { describe, expect, it } from "vitest";
import { trajectoryLooksHuman } from "@/lib/human-check";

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
