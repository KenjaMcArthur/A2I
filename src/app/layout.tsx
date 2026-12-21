import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { Sidebar, SidebarFallback } from "@/components/layout/sidebar";
import { AskA2ikProvider, AskA2ikPanel } from "@/components/layout/ask-a2ik";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "A2IK", template: "%s · A2IK" },
  description: "Acquisition & Integration Intelligence (proof of concept, synthetic data only)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full font-sans">
        <AskA2ikProvider>
          <Suspense fallback={<SidebarFallback />}>
            <Sidebar />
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
