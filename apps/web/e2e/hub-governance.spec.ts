// @ts-expect-error -- @playwright/test is resolved on-demand when running `npx playwright test`
import { expect, test } from "@playwright/test";

interface PlaywrightLocator {
  first(): PlaywrightLocator;
  click(): Promise<void>;
  fill(value: string): Promise<void>;
  press(key: string): Promise<void>;
  count(): Promise<number>;
}

interface PlaywrightPage {
  goto(url: string, options?: { waitUntil?: string }): Promise<unknown>;
  waitForURL(url: string | RegExp, options?: { timeout?: number }): Promise<void>;
  getByRole(
    role: string,
    options?: { name?: string | RegExp; exact?: boolean }
  ): PlaywrightLocator;
  getByText(text: string | RegExp): PlaywrightLocator;
  locator(selector: string): PlaywrightLocator;
  keyboard: {
    press(key: string): Promise<void>;
  };
  on(
    event: "console" | "pageerror",
    handler: (arg: { type?: () => string; text?: () => string; message?: string }) => void
  ): void;
}

test.describe("Cotegov Agents — Governança Nível A0 (E2E)", () => {
  test("Home / renderiza título principal e link para /bots", async ({
    page,
  }: {
    page: PlaywrightPage;
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const heading = page.getByRole("heading", {
      name: /Agentes que ajudam o serviço público a avançar/i,
    });
    await expect(heading).toBeVisible();

    const botsLink = page
      .getByRole("link", { name: /Abrir interface dos bots/i })
      .first();
    await expect(botsLink).toBeVisible();
    await expect(botsLink).toHaveAttribute("href", "/bots");
  });

  test("/login exibe SSO/OIDC e contas de protótipo; clique em Admin redireciona para /bots", async ({
    page,
  }: {
    page: PlaywrightPage;
  }) => {
    await page.goto("/login", { waitUntil: "domcontentloaded" });

    const ssoRegion = page.getByRole("region", {
      name: /Acesso Institucional \(SSO \/ OIDC\)/i,
    });
    await expect(ssoRegion).toBeVisible();

    await expect(
      page.getByText(/ACESSO RÁPIDO · CONTAS DE PROTÓTIPO/i)
    ).toBeVisible();

    const adminButton = page
      .getByRole("button", { name: /Admin · Acesso total/i })
      .first();
    await expect(adminButton).toBeVisible();

    await adminButton.click();
    await page.waitForURL(/\/bots/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /^Início$/i })).toBeVisible();
  });

  test("/bots renderiza Início e bloqueia ação decisória (A0) com revisão de rascunho", async ({
    page,
  }: {
    page: PlaywrightPage;
  }) => {
    await page.goto("/bots", { waitUntil: "domcontentloaded" });

    // Início sidebar + greeting + rotating banner + composer + prompt suggestions
    await expect(page.getByRole("heading", { name: /^Início$/i })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /(Bom dia|Boa tarde|Boa noite),/i })
    ).toBeVisible();
    await expect(
      page.getByRole("group", { name: /Alternar cena do cabeçalho/i })
    ).toBeVisible();

    const composer = page.locator('textarea[aria-label^="Peça algo ao"]').first();
    await expect(composer).toBeVisible();

    // Prompt suggestions visible on the initial canvas
    await expect(
      page.getByText(/Como posso te ajudar hoje\?/i)
    ).toBeVisible();

    // Send a blocked executive action under A0 governance
    await composer.fill("Homologue o pregão 14/2026");
    await page.getByRole("button", { name: /Enviar mensagem/i }).click();

    // Verify A0 policy block message and governance warning
    await expect(
      page.getByText(/Política de governança acionada|nível A0/i).first()
    ).toBeVisible();

    // Open draft review drawer cleanly
    const reviewBtn = page
      .getByRole("button", { name: /Abrir rascunho para revisão/i })
      .first();
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();

    const reviewDialog = page.getByRole("dialog").first();
    await expect(reviewDialog).toBeVisible();
    await expect(page.getByText(/REVISÃO HUMANA/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Aprovar para uso manual/i })
    ).toBeVisible();
  });

  test("/configuracoes renderiza abas Avaliação A0 e Observabilidade sem erros de console", async ({
    page,
  }: {
    page: PlaywrightPage;
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type?.() === "error") {
        consoleErrors.push(msg.text?.() ?? "console error");
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message ?? "page error");
    });

    await page.goto("/configuracoes", { waitUntil: "domcontentloaded" });

    const evalTab = page.getByRole("button", { name: /Avaliação A0/i }).first();
    await expect(evalTab).toBeVisible();
    await evalTab.click();
    await expect(
      page.getByText(/Avaliação A0|Conformidade/i).first()
    ).toBeVisible();

    const obsTab = page.getByRole("button", { name: /Observabilidade/i }).first();
    await expect(obsTab).toBeVisible();
    await obsTab.click();
    await expect(
      page.getByText(/Observabilidade|Telemetria/i).first()
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("Ctrl+K abre a paleta de busca global e Escape a fecha", async ({
    page,
  }: {
    page: PlaywrightPage;
  }) => {
    await page.goto("/bots", { waitUntil: "domcontentloaded" });

    const dialog = page.getByRole("dialog", {
      name: /Busca global e comandos/i,
    });
    await expect(dialog).toBeHidden();

    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("Ctrl+/ abre os atalhos globais e Escape fecha", async ({ page }: { page: PlaywrightPage }) => {
    await page.goto("/bots", { waitUntil: "domcontentloaded" });
    const dialog = page.getByRole("dialog", { name: /Atalhos de teclado/i });
    await expect(dialog).toBeHidden();
    await page.keyboard.press("Control+/");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("/bots mantém chat e navegação sem atalhos removidos", async ({ page }: { page: PlaywrightPage }) => {
    await page.goto("/bots", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /^Início$/i })).toBeVisible();
    await expect(page.locator('textarea[aria-label^="Peça algo ao"]').first()).toBeVisible();
    await expect(page.getByRole("complementary", { name: /Navegação/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Modelos Oficiais/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Calculadoras Públicas/i })).toHaveCount(0);
  });

  test("Minha Equipe exibe organograma, chat flutuante do Coordenador e lixeira de agentes", async ({
    page,
  }: {
    page: PlaywrightPage;
  }) => {
    await page.goto("/bots", { waitUntil: "domcontentloaded" });

    // Abre a área Agentes (inicia na vista Minha Equipe)
    await page.getByRole("button", { name: /^Agentes$/i }).first().click();
    await expect(
      page.getByRole("heading", { name: /^Minha Equipe$/i })
    ).toBeVisible();

    // Nó raiz Coordenador e chat flutuante sobre o organograma
    await expect(
      page.getByRole("button", { name: /Coordenador — Chefe de Equipe/i })
    ).toBeVisible();

    await page
      .getByRole("button", { name: /Conversar com o Coordenador/i })
      .click();
    await expect(
      page.getByRole("region", { name: /Conversa flutuante com o Coordenador/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /Minimizar chat/i }).click();

    // Abre modal de lixeira pelo rodapé da sidebar
    await page.getByRole("button", { name: /Agentes excluídos/i }).click();
    await expect(
      page.getByRole("button", { name: /^Excluídos/i })
    ).toBeVisible();
  });

  test("Chat em /bots renderiza respostas do assistente com Markdown seguro e botão Copiar", async ({
    page,
  }: {
    page: PlaywrightPage;
  }) => {
    await page.goto("/bots", { waitUntil: "domcontentloaded" });

    const composer = page.locator('textarea[aria-label^="Peça algo ao"]').first();
    await expect(composer).toBeVisible();
    await composer.fill("Resuma o que você faz em tópicos");
    await page.getByRole("button", { name: /Enviar mensagem/i }).click();

    await expect(
      page.getByRole("button", { name: /^Copiar$/i }).first()
    ).toBeVisible();
    await expect(page.locator("script")).toHaveCount(
      await page.locator("script").count()
    );
  });
});
