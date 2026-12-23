import type { Metadata } from "next";
import { Hanken_Grotesk, JetBrains_Mono, Syne } from "next/font/google";
import { GlobalSearchModal } from "@/components/global-search-modal";
import { KeyboardShortcutsModal } from "@/components/keyboard-shortcuts-modal";
import "./globals.css";

const syne = Syne({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const hankenGrotesk = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Cotegov Agents — Agentes de IA governados para o serviço público",
  description:
    "Plataforma em desenvolvimento para apoiar equipes de órgãos públicos brasileiros com triagem assistida, fontes rastreáveis e revisão humana.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      className={`${syne.variable} ${hankenGrotesk.variable} ${jetbrainsMono.variable}`}
      data-theme="light"
      lang="pt-BR"
      suppressHydrationWarning
    >
      <body>
        {children}
        <GlobalSearchModal />
        <KeyboardShortcutsModal />
      </body>
    </html>
  );
}
