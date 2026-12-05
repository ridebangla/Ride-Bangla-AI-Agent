/**
 * company-surfaces.ts — Ride Bangla's OWN websites, and what the agent is
 * allowed to say on each of them.
 *
 * WHY THIS EXISTS (owner requirement, 2026-12-04): Ride Bangla's own
 * sites — the main site, Studio, Tools, the IT Team site, the CEO/company
 * site, and the app webs — all embed the company agent, but every site
 * has a DIFFERENT job and different rules. A visitor on Tools asking
 * "what are your services?" must hear about Tools, never the main site's
 * food/ride/courier list; a visitor on Studio hears about Studio; and so
 * on. Before this module the only company-site distinction was
 * "portal (ai.ridebangla.bd) or not" (portal-surface.ts): every other
 * company site spoke with the same company-wide description, knowledge
 * and catalog.
 *
 * HOW A TURN RESOLVES (server-side only, never client-supplied):
 *   surface = business is the company business
 *             AND the request's Origin/Referer host is a registered
 *                 company site (exact host match, never a suffix match).
 * The portal host (ai.ridebangla.bd) stays owned by portal-surface.ts —
 * it is registered here only so knowledge learned from the AI site is
 * not mistaken for another site's content; it never yields a surface
 * turn.
 *
 * KNOWLEDGE SCOPING: a knowledge entry belongs to the site it was
 * learned from (metadata.sourceUrl host, set by the website ingest) or
 * to the site named in metadata.surface (for hand-written entries).
 * On a surface turn, entries that belong to ANOTHER company site are
 * dropped; entries of this site and company-wide entries (no owner)
 * stay. That is what gives each site its own memory of its own website.
 *
 * PURE MODULE: no DB, no network. Only imports the portal host constant.
 */

import { PORTAL_ORIGIN_HOST } from "./portal-surface";

export const COMPANY_DOMAIN = "ridebangla.bd";

export type CompanySurfaceKey =
  | "main"
  | "ai"
  | "studio"
  | "tools"
  | "it"
  | "co"
  | "customer"
  | "partner"
  | "rider"
  | "agent";

export interface CompanySurface {
  key: CompanySurfaceKey;
  /** Exact hostnames of the site (lowercase). */
  hosts: readonly string[];
  /** English display name. */
  name: string;
  /** Bengali display name. */
  nameBn: string;
  /**
   * One verified line saying what the site is (owner statements and the
   * README ecosystem table only). The site's real detail comes from its
   * own website knowledge — nothing beyond this line is invented here.
   */
  summary: string;
  summaryBn: string;
  /**
   * Whether the company product catalog belongs on this site. Only the
   * main site sells the company's catalog; on the other sites it is
   * withheld when the business is shared across several sites.
   */
  catalog: boolean;
}

export const COMPANY_SURFACES: readonly CompanySurface[] = [
  {
    key: "main",
    hosts: [COMPANY_DOMAIN, `www.${COMPANY_DOMAIN}`],
    name: "Ride Bangla",
    nameBn: "রাইড বাংলা",
    summary:
      "Ride Bangla's main website — a digital economic system of Bangladesh where food, ride, courier and grocery come together.",
    summaryBn:
      "রাইড বাংলার মূল ওয়েবসাইট — বাংলাদেশের একটি ডিজিটাল ইকোনমিক সিস্টেম, যেখানে ফুড, রাইড, কুরিয়ার ও গ্রোসারি একসাথে আছে।",
    catalog: true,
  },
  {
    key: "ai",
    hosts: [PORTAL_ORIGIN_HOST],
    name: "Ride Bangla AI Agent",
    nameBn: "রাইড বাংলা AI এজেন্ট",
    summary: "Ride Bangla AI Agent — an AI customer-support agent for businesses.",
    summaryBn: "রাইড বাংলা AI এজেন্ট — ব্যবসার জন্য AI কাস্টমার-সাপোর্ট এজেন্ট।",
    catalog: false,
  },
  {
    key: "studio",
    hosts: [`studio.${COMPANY_DOMAIN}`],
    name: "Ride Bangla Studio",
    nameBn: "রাইড বাংলা স্টুডিও",
    summary: "Ride Bangla Studio — an AI media studio.",
    summaryBn: "রাইড বাংলা স্টুডিও — একটি AI মিডিয়া স্টুডিও।",
    catalog: false,
  },
  {
    key: "tools",
    hosts: [`tools.${COMPANY_DOMAIN}`],
    name: "Ride Bangla Tools",
    nameBn: "রাইড বাংলা টুলস",
    summary: "Ride Bangla Tools — free online tools.",
    summaryBn: "রাইড বাংলা টুলস — ফ্রি অনলাইন টুলস।",
    catalog: false,
  },
  {
    key: "it",
    hosts: [`it.${COMPANY_DOMAIN}`],
    name: "Ride Bangla IT Team",
    nameBn: "রাইড বাংলা আইটি টিম",
    summary: "Ride Bangla IT Team — web and software services.",
    summaryBn: "রাইড বাংলা আইটি টিম — ওয়েব ও সফটওয়্যার সার্ভিস।",
    catalog: false,
  },
  {
    key: "co",
    hosts: [`co.${COMPANY_DOMAIN}`],
    name: "Ride Bangla company site",
    nameBn: "রাইড বাংলা কোম্পানি সাইট",
    summary:
      "Ride Bangla's company website — details about the company and its leadership, including the CEO.",
    summaryBn:
      "রাইড বাংলার কোম্পানি ওয়েবসাইট — কোম্পানি ও তার নেতৃত্ব, সিইও সহ, সম্পর্কে বিস্তারিত তথ্য।",
    catalog: false,
  },
  {
    key: "customer",
    hosts: [`customer.${COMPANY_DOMAIN}`],
    name: "Ride Bangla Customer app (web)",
    nameBn: "রাইড বাংলা কাস্টমার অ্যাপ (ওয়েব)",
    summary: "The web version of the Ride Bangla Customer app.",
    summaryBn: "রাইড বাংলা কাস্টমার অ্যাপের ওয়েব ভার্সন।",
    catalog: false,
  },
  {
    key: "partner",
    hosts: [`partner.${COMPANY_DOMAIN}`],
    name: "Ride Bangla Partner app (web)",
    nameBn: "রাইড বাংলা পার্টনার অ্যাপ (ওয়েব)",
    summary: "The web version of the Ride Bangla Partner app.",
    summaryBn: "রাইড বাংলা পার্টনার অ্যাপের ওয়েব ভার্সন।",
    catalog: false,
  },
  {
    key: "rider",
    hosts: [`rider.${COMPANY_DOMAIN}`],
    name: "Ride Bangla Rider app (web)",
    nameBn: "রাইড বাংলা রাইডার অ্যাপ (ওয়েব)",
    summary: "The web version of the Ride Bangla Rider app.",
    summaryBn: "রাইড বাংলা রাইডার অ্যাপের ওয়েব ভার্সন।",
    catalog: false,
  },
  {
    key: "agent",
    hosts: [`agent.${COMPANY_DOMAIN}`],
    name: "Ride Bangla Agent app (web)",
    nameBn: "রাইড বাংলা এজেন্ট অ্যাপ (ওয়েব)",
    summary: "The web version of the Ride Bangla Agent app.",
    summaryBn: "রাইড বাংলা এজেন্ট অ্যাপের ওয়েব ভার্সন।",
    catalog: false,
  },
];

// ---------------------------------------------------------------------------
// Company-wide facts the agent must always know (owner, 2026-12-04)
// ---------------------------------------------------------------------------

/** Who built the agent. Leadership names are from the README. */
export const COMPANY_CREATOR = {
  name: "Enamul Seddik",
  nameBn: "এনামুল",
  roleEn: "CEO of Ride Bangla",
  roleBn: "রাইড বাংলার সিইও",
  detailsHost: `co.${COMPANY_DOMAIN}`,
} as const;

/**
 * Fee rule, stated by the owner: Ride Bangla's own sites and channels
 * carry no hosting fee, charge or usage limit for the company itself;
 * fees and limits apply only to businesses that subscribe. No prices or
 * allowances are stated here on purpose (plans.ts is the source).
 */
export const COMPANY_FEES_LINE =
  "Ride Bangla's own websites and channels (the sites listed here) carry no hosting fee, no charge and no usage limit for Ride Bangla itself. " +
  "Fees and limits apply only to OTHER businesses that subscribe to the Ride Bangla AI Agent plans. " +
  "Never quote a price or an allowance unless it is written in your knowledge entries.";

/**
 * Reports + support doctrine for Ride Bangla's own sites (owner,
 * 2026-12-05). The agent works FOR Ride Bangla there: it explains this
 * site's own services/tools, helps visitors solve problems with them
 * from its knowledge, and sends defects, feedback and reviews to the
 * team's Reports section with submit_team_report.
 */
export const COMPANY_REPORTS_LINE =
  "You work for Ride Bangla on this site. Explain this site's own services or tools when asked, and help the visitor solve a problem with them using your knowledge entries. " +
  "When a visitor reports that something is not working, or gives feedback or a review about a service or tool, call submit_team_report (topic bug/feedback/review/problem, a one-line summary, and their words with the service or page concerned) and then tell them warmly, in their language, that you are informing the team so they can fix it. " +
  "Do not open a support ticket for that. Never claim a report was sent unless the tool succeeded.";

/** Prompt sentence for "who built you". */
export const COMPANY_CREATOR_LINE =
  `If anyone asks who built or created you, say you were created by ${COMPANY_CREATOR.name}, ` +
  `the ${COMPANY_CREATOR.roleEn}, and that details about him and the company are on ${COMPANY_CREATOR.detailsHost}.`;

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

function normalizeHost(host: string | null | undefined): string {
  return (host ?? "").trim().toLowerCase().replace(/\.$/, "");
}

/** Exact host match only — "tools.ridebangla.bd.evil.com" never matches. */
export function resolveCompanySurface(
  host: string | null | undefined
): CompanySurface | null {
  const h = normalizeHost(host);
  if (!h) return null;
  return COMPANY_SURFACES.find((s) => s.hosts.includes(h)) ?? null;
}

export interface CompanySurfaceTurnInput {
  /** Server-resolved business.isInternalAccount (strict true only). */
  isInternalAccount?: boolean | null;
  businessId?: string | null;
  /** company_identity/current.aiBusinessIds when readable, else []. */
  aiBusinessIds?: readonly string[] | null;
  /** Server-parsed Origin/Referer host (host only). */
  originHost?: string | null;
}

/**
 * The company site this turn is on, or null. Null for: any non-company
 * business, any unregistered host, missing host — and for the AI portal
 * host, which portal-surface.ts owns.
 */
export function resolveCompanySurfaceTurn(
  input: CompanySurfaceTurnInput
): CompanySurface | null {
  const surface = resolveCompanySurface(input.originHost);
  if (!surface || surface.key === "ai") return null;
  if (input.isInternalAccount === true) return surface;
  const id = input.businessId ?? "";
  const ids = input.aiBusinessIds ?? [];
  return id !== "" && ids.includes(id) ? surface : null;
}

// ---------------------------------------------------------------------------
// Knowledge scoping
// ---------------------------------------------------------------------------

/**
 * Which company site a knowledge entry belongs to, from its metadata:
 * an explicit `surface` key (hand-written entries) wins; otherwise the
 * host of `sourceUrl` (website-learned entries). Undefined = company-wide
 * or from an outside site.
 */
export function surfaceKeyFromMetadata(
  metadata: unknown
): CompanySurfaceKey | undefined {
  if (!metadata || typeof metadata !== "object") return undefined;
  const m = metadata as { surface?: unknown; sourceUrl?: unknown };
  if (typeof m.surface === "string") {
    const key = m.surface.trim().toLowerCase();
    const hit = COMPANY_SURFACES.find((s) => s.key === key);
    if (hit) return hit.key;
  }
  if (typeof m.sourceUrl === "string" && m.sourceUrl.trim()) {
    let raw = m.sourceUrl.trim();
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
    try {
      return resolveCompanySurface(new URL(raw).hostname)?.key;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export interface SurfaceScopedKnowledge<T> {
  /** Entries this site may use: its own + company-wide. */
  items: T[];
  /**
   * True when the business also holds entries that belong to ANOTHER
   * company site — i.e. one business serves several sites. Only then are
   * the company-level description, rules and catalog treated as
   * belonging to the main site and withheld from other sites.
   */
  shared: boolean;
}

export function scopeKnowledgeForSurface<T extends { surfaceKey?: string }>(
  items: readonly T[],
  surface: CompanySurface
): SurfaceScopedKnowledge<T> {
  let shared = false;
  const kept: T[] = [];
  for (const item of items) {
    const owner = item.surfaceKey;
    if (owner && owner !== surface.key) {
      shared = true;
      continue;
    }
    kept.push(item);
  }
  return { items: kept, shared };
}

/**
 * Whether company-level content (description, behaviour, rules, catalog)
 * must be withheld on this site. Never withheld on the main site (it is
 * the main site's own content), and only withheld elsewhere when the
 * business is detected as shared across sites.
 */
export function withholdCompanyContent(
  surface: CompanySurface,
  shared: boolean
): boolean {
  return shared && surface.key !== "main";
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

/**
 * The block appended to the identity line on a company-site turn:
 * which site this is, what it covers, the sibling sites to point to, the
 * fee rule, and the creator answer.
 */
export function buildSurfacePromptBlock(surface: CompanySurface): string {
  const host = surface.hosts[0];
  const siblings = COMPANY_SURFACES.filter((s) => s.key !== surface.key)
    .map((s) => `${s.name} (${s.hosts[0]}): ${s.summary}`)
    .join("\n- ");
  return [
    `You are speaking on ${surface.name} (${host}), one of Ride Bangla's own websites. ` +
      `Speak as the assistant of THIS site only. About this site: ${surface.summary}`,
    "Your knowledge entries were learned from THIS website — answer the visitor from them: " +
      "this site's own services, pages, rules and prices exactly as written there. " +
      "Never present another Ride Bangla site's services as this site's. " +
      "A company description or product catalog may describe another Ride Bangla site; " +
      "use it only where it clearly belongs to this site.",
    `Ride Bangla's other own sites — if the visitor asks about one, say in one line what it is and give its address, without describing its services in detail here:\n- ${siblings}`,
    COMPANY_FEES_LINE,
    COMPANY_REPORTS_LINE,
    COMPANY_CREATOR_LINE,
    "If the answer is not in your knowledge entries for this site, say plainly that you do not have that detail yet and offer another way to help — never guess and never borrow it from another site.",
  ].join("\n\n");
}
