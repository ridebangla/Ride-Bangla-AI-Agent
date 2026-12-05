/**
 * team-reports.ts — visitor defect / feedback / review reports on Ride
 * Bangla's OWN sites, sent to the team's dedicated Reports section in the
 * main Admin Panel (collection `team_reports`, separate from tickets).
 *
 * Written by the company agent's `submit_team_report` tool (company-site
 * and AI-portal turns only — never tenant turns). Written with the Admin
 * SDK like the courier bridge's cross-app collections; the Admin Console
 * reads it (status: new → seen → resolved). Firestore rules for the new
 * collection are part of the single combined rules file.
 */

import { getAdminDb } from "./firestore";

export const TEAM_REPORTS_COLLECTION = "team_reports";
export const TEAM_REPORT_TOPICS = ["bug", "feedback", "review", "problem"] as const;
export type TeamReportTopic = (typeof TEAM_REPORT_TOPICS)[number];

export interface TeamReportInput {
  surfaceKey: string;
  siteHost: string;
  siteName: string;
  topic?: unknown;
  summary?: unknown;
  details?: unknown;
  businessId?: string | null;
  conversationId?: string | null;
  visitorName?: string | null;
  visitorContact?: string | null;
}

const clip = (v: unknown, n: number) =>
  typeof v === "string" ? v.trim().slice(0, n) : "";

/** Pure: validate + shape the document. Returns null when unusable. */
export function buildTeamReportDoc(
  input: TeamReportInput,
  now: Date = new Date()
): Record<string, unknown> | null {
  const summary = clip(input.summary, 200);
  const details = clip(input.details, 4000);
  if (summary.length < 3 && details.length < 3) return null;
  const t = clip(input.topic, 20).toLowerCase();
  const topic: TeamReportTopic = (TEAM_REPORT_TOPICS as readonly string[]).includes(t)
    ? (t as TeamReportTopic)
    : "problem";
  return {
    kind: "team_report",
    status: "new",
    topic,
    summary: summary || details.slice(0, 200),
    details,
    sourceSurface: input.surfaceKey,
    sourceWebsite: input.siteHost,
    sourceName: input.siteName,
    businessId: input.businessId ?? null,
    conversationId: input.conversationId ?? null,
    visitorName: clip(input.visitorName, 120) || null,
    visitorContact: clip(input.visitorContact, 200) || null,
    createdAt: now,
  };
}

export async function submitTeamReport(
  input: TeamReportInput
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const doc = buildTeamReportDoc(input);
  if (!doc) return { ok: false, error: "empty_report" };
  const ref = await getAdminDb().collection(TEAM_REPORTS_COLLECTION).add(doc);
  return { ok: true, id: ref.id };
}
