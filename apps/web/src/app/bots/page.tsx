import type { Metadata } from "next";
import { BotsWorkspace } from "@/components/bots-workspace";

export const metadata: Metadata = {
  title: "Interface dos Agentes · Cotegov Agents",
  description:
    "Protótipo da mesa de trabalho assistida com seis agentes especialistas, fontes citadas e revisão humana obrigatória.",
};

export default function BotsPage() {
  return (
    <main>
      <BotsWorkspace />
    </main>
  );
}
