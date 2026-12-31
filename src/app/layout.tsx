import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { LanguageProvider } from "@/components/language-provider";
import { InstallAppPrompt } from "@/components/install-app-prompt";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "XOVER UNIFORM STORE — Godown Inventory & POS System",
  description:
    "School uniform manufacturing, wholesale & retail inventory, central godown management, POS billing, UPI verification, and reporting system.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "XOVER Store",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f2042",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans bg-[#f4f6fa] text-slate-900 min-h-screen antialiased">
        <LanguageProvider>
          {children}
          <InstallAppPrompt />
          <Toaster
            position="top-right"
            richColors
            closeButton
            toastOptions={{
              className: "text-sm font-medium",
            }}
          />
        </LanguageProvider>
      </body>
    </html>
  );
}
