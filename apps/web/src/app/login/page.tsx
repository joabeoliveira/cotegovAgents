import type { Metadata } from "next";
import { LoginClient } from "./login-client";

export const metadata: Metadata = {
  title: "Entrar · Cotegov Agents",
  description:
    "Acesso institucional via SSO / OIDC ou sessão local para identificação do servidor na revisão humana e trilha de auditoria.",
};

export default function LoginPage() {
  return <LoginClient />;
}
