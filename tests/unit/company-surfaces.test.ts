import { describe, it, expect } from "vitest";
import {
  resolveCompanySurface,
  resolveCompanySurfaceTurn,
  surfaceKeyFromMetadata,
  scopeKnowledgeForSurface,
  withholdCompanyContent,
  buildSurfacePromptBlock,
  COMPANY_SURFACES,
} from "@/lib/company-surfaces";

const tools = COMPANY_SURFACES.find((s) => s.key === "tools")!;
const main = COMPANY_SURFACES.find((s) => s.key === "main")!;

describe("company surfaces", () => {
  it("matches hosts exactly, never by suffix", () => {
    expect(resolveCompanySurface("Tools.ridebangla.bd")?.key).toBe("tools");
    expect(resolveCompanySurface("tools.ridebangla.bd.evil.com")).toBeNull();
    expect(resolveCompanySurface("evilridebangla.bd")).toBeNull();
    expect(resolveCompanySurface(null)).toBeNull();
  });

  it("turn resolves only for the company business and never for the portal", () => {
    expect(
      resolveCompanySurfaceTurn({ isInternalAccount: true, originHost: "studio.ridebangla.bd" })?.key
    ).toBe("studio");
    expect(
      resolveCompanySurfaceTurn({ businessId: "t1", aiBusinessIds: [], originHost: "tools.ridebangla.bd" })
    ).toBeNull();
    expect(
      resolveCompanySurfaceTurn({ businessId: "c1", aiBusinessIds: ["c1"], originHost: "it.ridebangla.bd" })?.key
    ).toBe("it");
    expect(
      resolveCompanySurfaceTurn({ isInternalAccount: true, originHost: "ai.ridebangla.bd" })
    ).toBeNull();
  });

  it("derives entry ownership from surface or sourceUrl", () => {
    expect(surfaceKeyFromMetadata({ surface: "tools" })).toBe("tools");
    expect(surfaceKeyFromMetadata({ sourceUrl: "https://studio.ridebangla.bd/x" })).toBe("studio");
    expect(surfaceKeyFromMetadata({ sourceUrl: "https://other.com" })).toBeUndefined();
    expect(surfaceKeyFromMetadata(null)).toBeUndefined();
  });

  it("scopes knowledge and flags shared businesses", () => {
    const items = [
      { title: "a", surfaceKey: "tools" },
      { title: "b", surfaceKey: "studio" },
      { title: "c" },
    ];
    const r = scopeKnowledgeForSurface(items, tools);
    expect(r.items.map((i) => i.title)).toEqual(["a", "c"]);
    expect(r.shared).toBe(true);
    expect(withholdCompanyContent(tools, true)).toBe(true);
    expect(withholdCompanyContent(main, true)).toBe(false);
    expect(withholdCompanyContent(tools, false)).toBe(false);
  });

  it("prompt block carries site, fee rule and creator", () => {
    const p = buildSurfacePromptBlock(tools);
    expect(p).toContain("tools.ridebangla.bd");
    expect(p).toContain("no hosting fee");
    expect(p).toContain("Enamul Seddik");
    expect(p).toContain("co.ridebangla.bd");
  });
});

import { buildTeamReportDoc } from "@/lib/team-reports";

describe("team reports", () => {
  it("shapes a report and rejects empty ones", () => {
    const doc = buildTeamReportDoc({
      surfaceKey: "tools",
      siteHost: "tools.ridebangla.bd",
      siteName: "Ride Bangla Tools",
      topic: "bug",
      summary: "PDF merge fails",
      details: "Merge button does nothing",
    });
    expect(doc?.kind).toBe("team_report");
    expect(doc?.status).toBe("new");
    expect(doc?.sourceWebsite).toBe("tools.ridebangla.bd");
    expect(
      buildTeamReportDoc({ surfaceKey: "tools", siteHost: "h", siteName: "n", summary: "", details: "" })
    ).toBeNull();
    expect(
      buildTeamReportDoc({ surfaceKey: "tools", siteHost: "h", siteName: "n", topic: "weird", summary: "abc" })?.topic
    ).toBe("problem");
  });

  it("surface prompt tells the agent to report to the team", () => {
    expect(buildSurfacePromptBlock(tools)).toContain("submit_team_report");
  });
});
