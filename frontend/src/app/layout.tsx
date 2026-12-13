import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth/AuthProvider";
import {
  THEME_BOOT_SCRIPT,
  ThemeProvider,
} from "@/components/theme/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Amazon Route 53",
  description:
    "AWS Route 53–inspired DNS console clone with hosted zone management",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-aws-page text-aws-text">
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
