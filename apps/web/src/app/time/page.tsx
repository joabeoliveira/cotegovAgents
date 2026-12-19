import type { Metadata } from "next";
import { BotsWorkspace } from "@/components/bots-workspace";

export const metadata: Metadata = {
  title: "Time · Salas, Mensagens e Reuniões · Cotegov Agents",
  description:
    "Salas colaborativas entre servidores e bots, mensagens diretas e pautas assistidas no hub Cotegov Agents.",
};

export default function TimePage() {
  return <BotsWorkspace initialArea="time" />;
}
