import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cotegov Agents",
  description:
    "Plataforma de agentes de IA governados para órgãos públicos brasileiros.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
