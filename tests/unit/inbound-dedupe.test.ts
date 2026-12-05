import { describe, it, expect } from "vitest";
import { inboundDedupeDocId } from "@/lib/inbound-dedupe";

describe("inbound dedupe id", () => {
  it("is stable and scoped by business and provider", () => {
    const a = inboundDedupeDocId("b1", "meta", "mid.1");
    expect(a).toBe(inboundDedupeDocId("b1", "meta", "mid.1"));
    expect(a).not.toBe(inboundDedupeDocId("b2", "meta", "mid.1"));
    expect(a).not.toBe(inboundDedupeDocId("b1", "whatsapp", "mid.1"));
    expect(a).toMatch(/^[0-9a-f]{40}$/);
  });
});
