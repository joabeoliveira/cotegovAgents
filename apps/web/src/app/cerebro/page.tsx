import type { Metadata } from "next";
import { BotsWorkspace } from "@/components/bots-workspace";

export const metadata: Metadata = {
  title: "Cérebro · Base de Conhecimento · Cotegov Agents",
  description:
    "Fontes públicas versionadas, memória institucional e documentos de referência no hub Cotegov Agents.",
};

export default function CerebroPage() {
  return <BotsWorkspace initialArea="cerebro" />;
}
