import { describe, it, expect } from "vitest";
import {
  classifyComment,
  parseCommentModeration,
} from "@/lib/social/comment-moderation";

const on = parseCommentModeration(undefined);

describe("comment moderation", () => {
  it("hides abusive comments in English, Banglish and Bengali", () => {
    expect(classifyComment("you are a fucking scammer", on).category).toBe("abusive");
    expect(classifyComment("tui ekta harami", on).category).toBe("abusive");
    expect(classifyComment("তুই একটা হারামি", on).hide).toBe(true);
  });

  it("hides spam and links", () => {
    expect(classifyComment("earn money from home click here", on).category).toBe("spam");
    expect(classifyComment("visit www.example.xyz now", on).category).toBe("spam");
  });

  it("hides discouraging comments unless the owner turned it off", () => {
    expect(classifyComment("don't buy this, waste of money", on)).toMatchObject({
      category: "discouraging",
      hide: true,
    });
    expect(classifyComment("কেউ কিনবেন না, প্রতারক", on).hide).toBe(true);
    const keep = parseCommentModeration({ hideDiscouraging: false });
    const v = classifyComment("don't buy this", keep);
    expect(v.category).toBe("discouraging");
    expect(v.hide).toBe(false);
  });

  it("never hides genuine questions, praise or service complaints", () => {
    expect(classifyComment("What is the price of this?", on).hide).toBe(false);
    expect(classifyComment("দাম কত? ডেলিভারি হবে?", on).category).toBe("normal");
    const c = classifyComment("my order is late, still waiting", on);
    expect(c.category).toBe("complaint");
    expect(c.hide).toBe(false);
    expect(classifyComment("Great product, loved it!", on).category).toBe("normal");
  });

  it("does nothing when disabled or empty", () => {
    const off = parseCommentModeration({ enabled: false });
    expect(classifyComment("fuck you", off).hide).toBe(false);
    expect(classifyComment("", on).category).toBe("normal");
  });

  it("does not match inside longer words", () => {
    expect(classifyComment("a balanced diet shell", on).hide).toBe(false);
  });
});

describe("comment moderation — Bengali false positives", () => {
  const on2 = parseCommentModeration(undefined);
  it("does not hide harmless words that start like slurs", () => {
    expect(classifyComment("বালিশের দাম কত?", on2).hide).toBe(false);
    expect(classifyComment("বাজেট কত লাগবে?", on2).hide).toBe(false);
  });
  it("still hides the whole-token slur", () => {
    expect(classifyComment("তোর বাল", on2).category).toBe("abusive");
  });
});
