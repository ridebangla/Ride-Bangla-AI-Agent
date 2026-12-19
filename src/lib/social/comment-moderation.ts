/**
 * comment-moderation.ts — decides whether a public FB/IG comment should be
 * hidden from the business's page automatically (owner requirement,
 * 2026-12-19: abusive, spammy and "don't buy / bad product" comments are
 * hidden quietly; real questions get a proper reply).
 *
 * PURE: no DB, no network. Precedence: abusive > spam > discouraging >
 * complaint > normal. Only the first three hide.
 *
 *  - abusive      profanity / slurs / threats (Bengali, Banglish, English)
 *  - spam         links, solicitations, "earn money", betting
 *  - discouraging "don't buy", "scam", "fake", "waste of money" — hidden
 *                 unless the owner turned `hideDiscouraging` off
 *  - complaint    a genuine service problem (late, damaged, refund) — NOT
 *                 hidden: the agent replies with empathy and the owner
 *                 sees it in the inbox
 *
 * Keyword matching is deliberately conservative on the hide side for
 * ambiguous words, and every hide is stored with its category + matched
 * term so the owner can audit and unhide from the page.
 */

export type CommentCategory =
  | "abusive"
  | "spam"
  | "discouraging"
  | "complaint"
  | "normal";

export interface CommentModerationSettings {
  enabled: boolean;
  hideDiscouraging: boolean;
}

export interface CommentVerdict {
  category: CommentCategory;
  hide: boolean;
  matched: string | null;
}

/** Missing settings mean ON (same missing-means-on rule as other switches). */
export function parseCommentModeration(raw: unknown): CommentModerationSettings {
  const o =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    enabled: o.enabled !== false,
    hideDiscouraging: o.hideDiscouraging !== false,
  };
}

// Word-boundary matched (Latin script).
const EN_ABUSE = [
  "fuck", "fucking", "fucker", "shit", "bitch", "bastard", "asshole",
  "motherfucker", "dick", "slut", "whore", "pussy", "idiot", "stupid",
  "moron", "retard", "scumbag", "go to hell", "i will kill", "kill you",
  // Banglish
  "harami", "haramzada", "haramjada", "madarchod", "maderchod", "bokachoda",
  "chudi", "chuda", "chudir", "magi", "khanki", "kutta", "kuttar bachcha",
  "shuorer", "shuor", "bal", "bessha", "behaya", "gandu", "bhodai",
];
// Substring matched (Bengali script has no reliable \b).
const BN_ABUSE = [
  "হারামি", "হারামজাদা", "হারামজাদি", "মাদারচোদ", "মাদারচুদ", "চুদি", "চোদ",
  "চুদ", "খানকি", "খানকির", "মাগি", "মাগী", "কুত্তা", "কুত্তার", "শুয়োর",
  "শুওর", "বেজন্মা", "বেশ্যা", "গান্ডু", "ভোদা", "বাল", "ধর্ষণ করব",
  "মেরে ফেলব", "খুন করব", "জুতা মারব", "লাত্থি", "বোকাচোদা", "পাগল ছাগল",
];

const EN_SPAM = [
  "earn money", "make money", "work from home", "click the link", "click here",
  "follow me", "follow back", "check my profile", "dm me", "dm for",
  "whatsapp me", "contact me on", "casino", "betting", "free followers",
  "crypto", "bitcoin", "investment", "loan offer", "promote your",
  "buy followers", "forex",
];
const BN_SPAM = [
  "ইনকাম করুন", "টাকা ইনকাম", "ঘরে বসে আয়", "লিংকে ক্লিক", "লিঙ্কে ক্লিক",
  "আমার প্রোফাইল", "হোয়াটসঅ্যাপ করুন", "বেটিং", "ক্যাসিনো", "ফলো দিন",
  "ফলো করুন আমাকে",
];
const URL_RE = /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|net|org|xyz|top|click|info|bd|link)\b\/?\S*/i;
const PHONE_SOLICIT_RE = /(?:whatsapp|imo|telegram|call)\D{0,12}(?:\+?88)?01\d{9}/i;

const EN_DISCOURAGE = [
  "don't buy", "dont buy", "do not buy", "never buy", "do not order",
  "don't order", "dont order", "scam", "scammer", "fraud", "fake product",
  "fake shop", "cheater", "cheat", "waste of money", "worst", "rubbish",
  "garbage", "useless", "not worth", "bad product", "poor quality",
  "low quality", "ripoff", "rip off", "pathetic", "disgusting",
  "avoid this", "stay away",
  // Banglish
  "kinben na", "kinbo na", "kinio na", "protarok", "dhoka", "vua", "bhua",
  "faltu", "baje product", "valo na", "bhalo na",
];
const BN_DISCOURAGE = [
  "কিনবেন না", "কিনো না", "কিনবো না", "কিনিস না", "অর্ডার করবেন না",
  "অর্ডার দিয়েন না", "প্রতারক", "প্রতারণা", "ফ্রড", "ধোঁকা", "ধোকা", "ভুয়া",
  "স্ক্যাম", "ঠগ", "টাকা নষ্ট", "টাকার অপচয়", "ভালো না", "ভাল না",
  "বাজে প্রোডাক্ট", "বাজে মানের", "বাজে", "ফালতু", "জঘন্য", "নিম্নমানের",
  "চোর", "এড়িয়ে চলুন", "সাবধান",
];

const EN_COMPLAINT = [
  "late", "delay", "delayed", "damaged", "broken", "wrong item", "wrong product",
  "not received", "didn't receive", "didnt receive", "refund", "return",
  "missing", "never came", "still waiting", "no response", "not replying",
];
const BN_COMPLAINT = [
  "দেরি", "পাইনি", "পাই নাই", "আসেনি", "আসে নাই", "ভাঙা", "নষ্ট", "ভুল প্রোডাক্ট",
  "রিফান্ড", "ফেরত", "কম দিয়েছে", "সাড়া দিচ্ছেন না", "উত্তর দিচ্ছেন না",
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/(.)\1{3,}/g, "$1$1"); // "fuuuuck" -> "fuuck"
}

function findLatin(text: string, words: readonly string[]): string | null {
  for (const w of words) {
    const re = new RegExp(
      `(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\']/g, "\\$&").replace(/'/g, "['’]?")}(?=$|[^a-z0-9])`,
      "i"
    );
    if (re.test(text)) return w;
  }
  return null;
}
// Short Bengali words that are also prefixes of harmless words
// (বাল → বালিশ "pillow", বাজে → বাজেট "budget"): matched as whole tokens only.
const BN_TOKEN_ONLY = new Set(["বাল", "বাজে", "চোর", "ঠগ", "ভুয়া", "চোদ", "চুদ", "ফেরত", "নষ্ট"]);
const BN_LETTER = /[\u0980-\u09FF]/;
function findBn(text: string, words: readonly string[]): string | null {
  for (const w of words) {
    let from = 0;
    for (;;) {
      const i = text.indexOf(w, from);
      if (i < 0) break;
      if (!BN_TOKEN_ONLY.has(w)) return w;
      const before = i > 0 ? text[i - 1] : "";
      const after = text[i + w.length] ?? "";
      if (!BN_LETTER.test(before) && !BN_LETTER.test(after)) return w;
      from = i + 1;
    }
  }
  return null;
}

export function classifyComment(
  rawText: string,
  settings: CommentModerationSettings = parseCommentModeration(undefined)
): CommentVerdict {
  const text = normalize(rawText ?? "");
  const none: CommentVerdict = { category: "normal", hide: false, matched: null };
  if (!text.trim() || !settings.enabled) return none;

  const abuse = findLatin(text, EN_ABUSE) ?? findBn(text, BN_ABUSE);
  if (abuse) return { category: "abusive", hide: true, matched: abuse };

  const spamTerm =
    findLatin(text, EN_SPAM) ??
    findBn(text, BN_SPAM) ??
    (URL_RE.test(text) ? "link" : null) ??
    (PHONE_SOLICIT_RE.test(text) ? "phone-solicit" : null);
  if (spamTerm) return { category: "spam", hide: true, matched: spamTerm };

  const disc = findLatin(text, EN_DISCOURAGE) ?? findBn(text, BN_DISCOURAGE);
  if (disc) {
    return {
      category: "discouraging",
      hide: settings.hideDiscouraging,
      matched: disc,
    };
  }

  const comp = findLatin(text, EN_COMPLAINT) ?? findBn(text, BN_COMPLAINT);
  if (comp) return { category: "complaint", hide: false, matched: comp };

  return none;
}
