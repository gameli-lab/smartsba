import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { GlobalHeader } from "@/components/layout/global-header";
import { GlobalFooter } from "@/components/layout/global-footer";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { SessionTimeoutProvider } from "@/components/providers/session-timeout-provider";
import { OnlineStatusProvider } from "@/components/providers/online-status-provider";
import { FormAutosaveProvider } from "@/components/providers/form-autosave-provider";
import { PwaServiceWorker } from "@/components/providers/pwa-service-worker";
import { OfflineSnapshotProvider } from "@/components/providers/offline-snapshot-provider";
import { getSessionTimeoutMinutes } from "@/lib/session-timeout";

export const dynamic = 'force-dynamic'

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SmartSBA - School-Based Assessment System",
  description:
    "Modern school assessment system for managing student grades, tracking progress, and generating comprehensive reports.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SmartSBA",
  },
  icons: {
    apple: "/icons/smartsba-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const sessionTimeoutMinutes = await getSessionTimeoutMinutes()

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased flex min-h-screen flex-col overflow-x-hidden bg-background text-foreground`}
        suppressHydrationWarning
      >
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => {
              try {
                const saved = localStorage.getItem('theme');
                const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                const shouldUseDark = saved ? saved === 'dark' : systemDark;
                document.documentElement.classList.toggle('dark', shouldUseDark);
              } catch {}
            })();`,
          }}
        />
        <OnlineStatusProvider>
          <PwaServiceWorker />
          <ThemeProvider>
            <SessionTimeoutProvider timeoutMinutes={sessionTimeoutMinutes}>
              <OfflineSnapshotProvider>
                <GlobalHeader />
                <main className="flex-1">
                  <FormAutosaveProvider>{children}</FormAutosaveProvider>
                </main>
                <GlobalFooter />
              </OfflineSnapshotProvider>
            </SessionTimeoutProvider>
          </ThemeProvider>
        </OnlineStatusProvider>
      </body>
    </html>
  );
}
