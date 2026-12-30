import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { Suspense } from "react";
import { TopBar, TopBarFallback } from "@/components/layout/top-bar";
import { AskA2ikProvider, AskA2ikPanel } from "@/components/layout/ask-a2ik";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "A2IK", template: "%s · A2IK" },
  description: "Acquisition & Integration Intelligence (proof of concept, synthetic data only)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${figtree.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <AskA2ikProvider>
          <Suspense fallback={<TopBarFallback />}>
            <TopBar />
          </Suspense>
          <div className="flex min-w-0 flex-1">
            <main className="min-w-0 flex-1">{children}</main>
            {/* The panel reads the URL (usePathname) to follow the current acquisition. */}
            <Suspense fallback={null}>
              <AskA2ikPanel />
            </Suspense>
          </div>
        </AskA2ikProvider>
      </body>
    </html>
  );
}
