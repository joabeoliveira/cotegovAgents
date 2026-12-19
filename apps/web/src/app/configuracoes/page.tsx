import type { Metadata } from "next";
import { BotsWorkspace } from "@/components/bots-workspace";

export const metadata: Metadata = {
  title: "Configurações · Governança A0 · Cotegov Agents",
  description:
    "Preferências de aparência, notificações, governança A0, permissões e trilha de auditoria do Cotegov Agents.",
};

export default function ConfiguracoesPage() {
  return <BotsWorkspace initialArea="config" />;
}
