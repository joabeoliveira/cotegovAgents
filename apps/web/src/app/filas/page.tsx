import type { Metadata } from "next";
import { BotsWorkspace } from "@/components/bots-workspace";

export const metadata: Metadata = {
  title: "Filas · Triagem Assistida · Cotegov Agents",
  description:
    "Fila de demandas internas com triagem assistida por bots, fontes citadas e revisão humana obrigatória.",
};

export default function FilasPage() {
  return <BotsWorkspace initialArea="crm" />;
}
