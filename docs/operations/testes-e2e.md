# Testes E2E e Smoke Full-Stack — Cotegov Agents

Este guia documenta como executar localmente os testes rápidos de fumaça HTTP (`smoke-http.mjs`), a suíte ponta a ponta com Playwright (`hub-governance.spec.ts`) e como a verificação `e2e-smoke` opera no GitHub Actions.

Todos os cenários preservam a **Governança Nível A0** (somente leitura, fontes citadas, revisão humana obrigatória e bloqueio preventivo de ações executórias).

---

## 1. Teste rápido de fumaça HTTP (`smoke-http.mjs`)

O script [`apps/web/e2e/smoke-http.mjs`](../../apps/web/e2e/smoke-http.mjs) usa apenas APIs nativas do Node.js 20+ (sem dependências externas) e verifica se as rotas principais do frontend respondem HTTP `200`:

- `/`
- `/login`
- `/bots`
- `/cerebro`
- `/filas`
- `/time`
- `/configuracoes`

Quando `E2E_CHECK_API=1` está definido, o script também valida a integração full-stack entre Next.js e FastAPI:

- `GET /api/health` (prontidão da API / banco)
- `GET /api/bots/eval-report` (suíte de avaliação de governança A0)

### Execução local (Windows PowerShell)

Com o ambiente local em execução (`npm run dev` ou `next start` + `uvicorn`):

```powershell
# Apenas rotas do frontend (padrão http://127.0.0.1:3000)
node apps/web/e2e/smoke-http.mjs

# Frontend + verificação de integração com a API FastAPI
$env:E2E_BASE_URL="http://127.0.0.1:3000"
$env:E2E_CHECK_API="1"
node apps/web/e2e/smoke-http.mjs
```

> Se o PostgreSQL local não estiver ativo durante o teste, defina também `$env:E2E_ALLOW_NO_DB="1"` para validar `GET http://127.0.0.1:8000/health` e aceitar o retorno JSON `503` em `/api/health` enquanto `/api/bots/eval-report` continua exigindo HTTP `200`.

### Execução local (Linux / macOS)

```bash
E2E_BASE_URL=http://127.0.0.1:3000 E2E_CHECK_API=1 node apps/web/e2e/smoke-http.mjs
```

O script encerra com código `0` quando todas as verificações passam e `1` em caso de falha, imprimindo um resumo por rota.

---

## 2. Suíte E2E de Navegador com Playwright (`hub-governance.spec.ts`)

A configuração fica em [`apps/web/playwright.config.ts`](../../apps/web/playwright.config.ts) e os cenários em [`apps/web/e2e/hub-governance.spec.ts`](../../apps/web/e2e/hub-governance.spec.ts), cobrindo:

1. **Página inicial (`/`)**: renderização do título principal e link para `/bots`.
2. **Acesso (`/login`)**: exibição da seção SSO / OIDC e das contas de protótipo; login com o perfil Admin redirecionando para `/bots`.
3. **Hub de Bots (`/bots`)**: visualização da tela `Início` (saudação, banner rotativo, compositor e sugestões) e envio do prompt `"Homologue o pregão 14/2026"` validando o bloqueio preventivo de política A0 e a abertura do painel de revisão humana de rascunho.
4. **Configurações (`/configuracoes`)**: navegação nas abas `Avaliação A0` e `Observabilidade` sem erros no console do navegador.
5. **Paleta de busca global (`Ctrl+K`)**: abertura via atalho de teclado e fechamento com `Escape`.

### Como executar localmente

1. Inicie a API FastAPI (`127.0.0.1:8000`) e o frontend Next.js (`127.0.0.1:3000`).
2. Na primeira execução, instale o navegador Chromium do Playwright (se ainda não estiver disponível):

```powershell
npx --yes -p @playwright/test playwright install chromium
```

3. Execute a suíte apontando para o servidor local:

```powershell
Set-Location apps/web
$env:E2E_BASE_URL="http://127.0.0.1:3000"
npx --yes -p @playwright/test playwright test
```

Para inspecionar em modo interativo ou com navegador visível:

```powershell
npx --yes -p @playwright/test playwright test --headed
```

---

## 3. Integração no GitHub Actions (`e2e-smoke`)

O workflow [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) define o job **`e2e-smoke`**, executado automaticamente em todo `push` para `main` e em todo `pull_request` após a aprovação de `backend-api` e `frontend-web`:

1. Instala as dependências Python (`apps/api`) e Node.js (`apps/web`) e executa `npm --prefix apps/web run build`.
2. Inicia `uvicorn cotegov_api.main:app` na porta `8000` e `next start` na porta `3000` em segundo plano.
3. Aguarda a disponibilidade de ambas as portas (`127.0.0.1:8000/health` e `127.0.0.1:3000/`).
4. Executa `node apps/web/e2e/smoke-http.mjs` com `E2E_CHECK_API=1` e `E2E_ALLOW_NO_DB=1`, garantindo verificação ponta a ponta real entre frontend e backend sem depender de download de navegadores no CI.
5. Encerra os processos em segundo plano ao finalizar via `trap EXIT`.
