/**
 * fonts.ts — fonts for the premium landing themes.
 *
 * Only Inter (a single variable font, already used by the app shell) is
 * loaded through next/font/google. The display/serif faces (Space Grotesk,
 * Playfair Display, Lora, Sora) are NOT fetched at build time any more:
 * with Next 16 + Turbopack on Vercel, Google's multi-weight / italic CSS
 * responses made the build fail ("next/font/google queries have exactly
 * one entry"), taking every deployment down. They are served as system
 * font stacks instead (see LP_SYSTEM_FONT_VARS), which also keeps the
 * strict CSP (`font-src 'self' data:`) intact — no third-party font host.
 *
 * Each theme still references `var(--lp-f-*)` from `src/lib/landing-themes.ts`.
 * Bengali glyphs fall back to the system Bengali font as before.
 */
import { Inter } from "next/font/google";

export const lpFontInter = Inter({
  subsets: ["latin"],
  variable: "--lp-f-inter",
  display: "swap",
});

/** CSS variable definitions for the faces that are no longer downloaded. */
export const LP_SYSTEM_FONT_VARS = `
  .lp-sysfonts {
    --lp-f-grotesk: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans Bengali", sans-serif;
    --lp-f-sora: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans Bengali", sans-serif;
    --lp-f-playfair: Georgia, "Times New Roman", "Noto Serif", "Noto Serif Bengali", serif;
    --lp-f-lora: Georgia, "Times New Roman", "Noto Serif", "Noto Serif Bengali", serif;
  }`;

/** Classes applied once on the landing page root element. */
export const lpFontVariables = `${lpFontInter.variable} lp-sysfonts`;
