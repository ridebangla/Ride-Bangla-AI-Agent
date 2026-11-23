import type { Metadata } from "next";

// Signed-in area: never indexed. (robots.txt does not block it, so crawlers can see this.)
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
