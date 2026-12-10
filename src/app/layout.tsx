import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

import { CookieConsent } from "@/components/cookie-consent";
import { Providers } from "@/components/providers";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

// Fonts are self-hosted (see src/app/fonts/README.md): next/font/google fetches
// from fonts.gstatic.com at build time, which intermittently 404s in CI. These
// are the variable (weight-axis) woff2 files, vendored into the repo.
const spaceGrotesk = localFont({
  src: "./fonts/space-grotesk-latin-wght-normal.woff2",
  variable: "--font-space-grotesk",
  weight: "400 700",
  display: "swap",
});

const dmSans = localFont({
  src: "./fonts/dm-sans-latin-wght-normal.woff2",
  variable: "--font-dm-sans",
  weight: "400 600",
  display: "swap",
});

const description =
  "Reúna treinos, dietas, check-ins e mensagens automáticas em um só lugar. Menos tempo no celular, mais resultado para seus alunos.";

export const metadata: Metadata = {
  metadataBase: new URL("https://progressocoach.com"),
  title: "Progresso Coach — Gestão para personal coaches",
  description,
  applicationName: "Progresso Coach",
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: "Progresso Coach",
    title: "Progresso Coach — Gestão para personal coaches",
    description,
  },
  twitter: {
    card: "summary_large_image",
    title: "Progresso Coach — Gestão para personal coaches",
    description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${spaceGrotesk.variable} ${dmSans.variable} h-full scroll-smooth antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <Providers>{children}</Providers>
        <CookieConsent />
      </body>
    </html>
  );
}
