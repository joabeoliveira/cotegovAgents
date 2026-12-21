# Status do projeto — Cotegov Agents

**Atualizado em:** 20 de dezembro de 2026  
**Situação geral:** MVP assistido tecnicamente completo em ambiente local e CI (hub completo com tela Início rotativa, avatares animados, busca `Ctrl+K`, conectores cifrados em repouso, provedor de IA configurável pela interface, IA governada A0 + LGPD, RAG vetorial com upload de PDF/DOCX, consultas públicas PNCP/Compras.gov, exportação oficial `.docx`/`.md`, rotinas executáveis, isolamento multi-unidade, RBAC, SSO OIDC, avaliação sintética 10/10, observabilidade Prometheus e suíte E2E/CI). Aceite institucional e preparação operacional no órgão piloto seguem pendentes.

Este documento acompanha o que já existe no repositório, o que está em andamento e as pendências para concluir o MVP. Um item só é considerado implementado quando há evidência no código, na documentação ou em validação registrada. Requisitos descritos no roadmap ainda são planos, não funcionalidades entregues.

## Resumo executivo

- **Implementado:** scaffold executável de frontend Next.js, API FastAPI e PostgreSQL com imagem pgvector; verificações básicas de saúde e prontidão; primeira demonstração interativa do fluxo de triagem.
- **Implementado:** página inicial ampliada com hero ilustrado original, prévia de conversa com agente, seções de agentes e fluxo de trabalho, além da demonstração interativa.
- **Implementado:** seção de equipe atualizada com vídeo contínuo sem som em loop (`apps/web/public/videos/cotegov-agent-team.mp4`).
- **Implementado:** hub interno completo (`/bots`, `/cerebro`, `/filas`, `/time`, `/configuracoes`) integrado via proxies Next.js (`/api/bots`, `/api/connectors`, `/api/workspace`) à API FastAPI + PostgreSQL (com fallback seguro em memória quando o banco local está offline).
- **Implementado:** camada de IA governada no servidor (`apps/api/src/cotegov_api/ai_provider.py`) com política pré-chamada A0 (bloqueio de ações decisórias/externas), abstinência segura em entradas ambíguas, mascaramento LGPD de CPF, recuperação de fontes reais do Cérebro (`wiki_pages`), consultas públicas ao vivo somente leitura (A0) no PNCP e Compras.gov.br (`apps/api/src/cotegov_api/public_tools.py`) e suporte a provedor OpenAI-compatible/OpenRouter via `.env`.
- **Implementado:** autenticação local com sessão no servidor (`apps/api/src/cotegov_api/auth.py`, cookie `HttpOnly` em `user_sessions`, tela `/login` e menu de sessão no cabeçalho do HUB) vinculando a identidade real do servidor revisor na trilha de auditoria.
- **Implementado:** motor de conectores (`apps/api/src/cotegov_api/connectors.py`) com 19 conectores do setor público (Cotegov, RepactuaGov, Google Workspace via OAuth 2.0, Microsoft 365, Telegram, WhatsApp Business, PNCP, Compras.gov.br, Notion, Airtable, etc.) e ferramentas customizadas HTTP/API e MCP.
- **Implementado:** criptografia de segredos em repouso (`apps/api/src/cotegov_api/crypto.py`, `CONNECTOR_SECRET_KEY`) aplicada à persistência de credenciais de conectores e ferramentas customizadas, além de suíte formal de avaliação sintética A0/LGPD (`apps/api/src/cotegov_api/eval_suite.py`, `GET /api/v1/bots/eval-report`), painel **Avaliação A0 & Conformidade** com exportação JSON/Markdown e exportação **CSV** da Trilha de Auditoria em `/configuracoes`.
- **Implementado:** controle de acesso por perfil (RBAC em `apps/api/src/cotegov_api/auth.py` com `permissions` na sessão, `require_permission` em mutações administrativas/conectores e proteção visual em `/configuracoes`) e telemetria/observabilidade da API (`apps/api/src/cotegov_api/metrics.py`, `GET /api/v1/metrics`, `GET /api/v1/metrics/prometheus`, proxy `/api/metrics` e painel **Observabilidade & Telemetria** em `/configuracoes`).
- **Implementado:** busca global `Ctrl+K` / `Cmd+K` no HUB (`apps/web/src/components/global-search-modal.tsx` + `GET /api/v1/workspace/search` em Wiki, Filas e Salas) e documentação operacional de piloto (`docs/operations/runbook-operacao-piloto.md` e `docs/operations/checklist-aceite-piloto.md`).
- **Implementado:** isolamento multi-unidade (`org_unit` / `scopedUnit` em rascunhos, filas e busca em `bots.py` e `workspace.py`), persistência de catálogo customizado (`GET`/`PUT /api/v1/bots/catalog` para bots, skills e rotinas em `bot_catalog_store`) e fluxo configurável de **SSO / OIDC** (`OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `/api/v1/auth/oidc/config|start|callback` + bloco SSO na tela `/login`).
- **Implementado:** ingestão documental de `.pdf`, `.docx`, `.md` e `.txt` com chunking e busca semântica vetorial (`apps/api/src/cotegov_api/rag_vectors.py`, `pgvector` no PostgreSQL com fallback em memória por similaridade de cosseno), endpoint `POST /api/v1/workspace/wiki/upload`, upload com feedback de indexação em `/cerebro`, sincronização automática de Bots/Skills/Rotinas com `/api/bots/catalog` e pipeline de CI no GitHub Actions (`.github/workflows/ci.yml`).
- **Implementado:** configuração de provedor de IA pelo navegador (`/configuracoes` → `IA & Governança`, `GET`/`PUT /api/v1/bots/ai-config` + `POST /api/v1/bots/ai-config/test` com presets OpenRouter, OpenAI, Gemini, Ollama e Regras Locais A0, chave cifrada em repouso via `crypto.py`), padronização do `<BotAvatar />` animado em todo o HUB (`/bots`, `/time`, `/filas`, `Rotinas`/`Skills`), suíte E2E Playwright (`apps/web/e2e/hub-governance.spec.ts`) e smoke test full-stack (`smoke-http.mjs`) integrado ao job `e2e-smoke` do GitHub Actions.
- **Implementado:** exportação oficial de rascunhos revisados em **Word (`.docx`)** e **Markdown (`.md`)** (`apps/api/src/cotegov_api/document_export.py`, `GET /api/v1/bots/drafts/{id}/export` + botões no drawer de revisão humana) e execução real de rotinas no servidor (`POST /api/v1/bots/routines/run` + trilha `"Rotina A0"` + botão *Executar agora* conectado em `/bots`), além do popover **Personalizar barra de navegação** persistido em `localStorage` e novo layout de **Configurações** com sub-abas segmentadas.
- **Implementado:** controles transversais de governança e rastreabilidade — **Kill-Switch Global A0** (`GET`/`PUT /api/v1/bots/kill-switch` pausando chat e rotinas para operação manual), **Limpeza de Retenção LGPD** (`POST /api/v1/bots/retention/purge`), **Auditoria Correlacionada** (`X-Request-ID` / `correlation_id` na API, na UI e na coluna `CorrelationID` do CSV) e **Versionamento de Documentos no Cérebro** (`wiki_page_versions`, `GET .../versions`, `POST .../restore` + drawer *Histórico* em `/cerebro`).
- **Pendente:** aceite institucional formal e preparação operacional no órgão piloto (definição de patrocinadores, DPO, chaves de produção e execução do [checklist-aceite-piloto.md](operations/checklist-aceite-piloto.md)).

## Entregas implementadas

| Área | Evidência atual | Situação |
|---|---|---|
| Frontend | Página inicial informativa em `apps/web/src/app/page.tsx`, com princípios do produto e consulta manual do estado dos serviços | Implementado como scaffold |
| Página inicial | Design system tátil 3D inspirado no SquadOS, tema claro/escuro, navegação flutuante, prévia interativa com revisão humana, abas de recursos, equipe interativa, bento de governança, marquee com pausa, FAQ e rodapé noturno | Implementada e validada com `lint:web`, `typecheck:web` e `build:web` |
| Demonstração de triagem | `apps/web/src/components/triage-demo.tsx` oferece solicitação sintética, classificação ilustrativa, rascunho editável, marcação de revisão e descarte local | Implementado no navegador; regras simples, sem modelo de IA, persistência ou chamada à API |
| Equipe de agentes | `apps/web/src/components/agent-team.tsx` apresenta a cena da equipe com vídeo contínuo sem som em loop (buffer duplo com *crossfade*), indicador de estação e lista de tarefas | Implementada e validada com `typecheck` e `lint`; respeita movimento reduzido |
| Hub interno (`/bots`, `/cerebro`, `/filas`, `/time`, `/configuracoes`) | `apps/web/src/components/bots-workspace.tsx`, `bots-management-views.tsx`, `skill-editor-modal.tsx`, `connectors-directory.tsx`, `brain-view.tsx`, `queues-view.tsx`, `team-view.tsx` e `settings-view.tsx` | Implementado e conectado à API FastAPI via `/api/bots`, `/api/connectors` e `/api/workspace`; validado com `typecheck`, `lint` e `next build` |
| API | FastAPI com `/health`, `/ready`, `/api/v1/bots` (chat governado A0/LGPD, rascunhos, auditoria), `/api/v1/connectors` (OAuth 2.0, validação ao vivo de tokens, HTTP/MCP) e `/api/v1/workspace` (Wiki, Filas, Salas, DMs, Configurações) | Implementado e validado com suíte `pytest` (`apps/api/tests/`) |
| Banco de dados | PostgreSQL com imagem pgvector no Compose; tabelas `connector_accounts`, `custom_tools`, `review_drafts`, `audit_events`, `wiki_pages`, `queue_tickets`, `workspace_settings`, `team_rooms` e `team_dms` criadas automaticamente pela API | Persistência local funcional com fallback em memória quando offline |
| Ambiente local | `docker-compose.yml`, `.env.example`, Dockerfiles e instruções no README / `Start-local.md` | Configurado para desenvolvimento local |
| Testes da API | `apps/api/tests/test_health.py`, `test_connectors.py`, `test_bots.py` e `test_workspace.py` cobrindo saúde, conectores, política A0, LGPD, RAG do Cérebro e persistência | Executados e passando com `pytest` |
| Documentação | Requisitos, arquitetura-alvo, stack recomendada e roadmap do MVP em `docs/` | Documentação de referência; não comprova implementação dos requisitos |

## Roadmap e progresso

| Fase | Objetivo | Situação | Próximo resultado verificável |
|---|---|---|---|
| **0 — Descoberta e governança** | Definir cenário para protótipo e sua demonstração | **Definido para demonstração** — triagem interna, Prefeitura de Pitanga como contexto de apresentação e Secretaria de Gestão Pública sugerida | Refinar exemplos sintéticos e referências públicas para apresentação |
| **1 — PoC offline** | Avaliar triagem, recuperação, citações, rascunhos, abstinência e segurança | **Iniciada como simulação local** — fluxo de interface usa regras demonstrativas; ainda sem modelo, corpus ou relatório | Criar casos sintéticos de avaliação e melhorar resultados e tratamento de incerteza |
| **2 — MVP assistido** | Sandbox com identidade, RAG filtrado, fila de revisão, auditoria e exportação | **Pendente** — apenas scaffold de interface e API; nenhum fluxo funcional do MVP identificado | Fluxo de ponta a ponta com fonte rastreável, revisão humana, isolamento e auditoria demonstrados |
| **3 — Piloto controlado** | Operar em uma unidade com dados autorizados, suporte e monitoramento | **Pendente** — sem evidência de preparação operacional ou aceite institucional | Piloto aprovado, treinamento e runbooks concluídos, métricas e rollback acompanhados |
| **4 — Integração de leitura** | Conectar fila ou sistema legado, preferencialmente em leitura | **Fora do escopo atual** — depende dos gates das fases anteriores | Adaptador aprovado, testes de contrato e reconciliação comprovados |
| **5 — Ações reversíveis controladas** | Habilitar ações limitadas com confirmação, autorização e rollback | **Fora do escopo atual** — exige aprovação e controles específicos | Ações com allowlist, responsável, evidência, confirmação e rollback testado |
| **6 — Escala** | Avaliar capacidade, custo, isolamento e novos casos | **Fora do escopo atual** — depende de evidência do piloto | Decisão formal de escalar, limitar, manter ou encerrar |

## Pendências prioritárias

1. **Avaliar e iterar a demonstração:** conferir exemplos esperados, incluir entradas ambíguas e registrar qualidade e defeitos do protótipo. O escopo está em [Descoberta do MVP — triagem interna e rascunho](product/descoberta-mvp-triagem.md).
2. **Conectar uma camada de IA:** substituir as regras demonstrativas por uma interface de provedor configurável, sem expor chaves no navegador; manter fontes e incertezas visíveis.
3. **Adicionar fontes públicas:** catalogar materiais do portal municipal e demonstrar citações/versionamento; não há recuperação documental implementada ainda.
4. **Construir o fluxo assistido:** persistência de casos e versões, identidade e autorização, recuperação filtrada, citações e revisão humana.
5. **Construir controles transversais:** isolamento por órgão/unidade, política antes de chamadas, minimização e retenção, auditoria correlacionada, exportação, interrupção e operação manual.
6. **Preparar eventual operação institucional:** integração, segurança e privacidade, acessibilidade, monitoramento, suporte, treinamento, incidentes, backup/restauração e rollback.

## Critério para considerar o MVP concluído

O MVP não deve ser marcado como concluído só porque a aplicação inicia. A conclusão para piloto depende dos critérios de aceite da seção 8 do [roadmap do MVP](roadmap/roadmap-mvp-validacao-orgaos-publicos.md): responsáveis definidos, versões e fontes rastreáveis, revisão humana, ausência de escrita externa automática, isolamento testado, auditoria reconstruível, exportação e rollback exercitados, e aceite institucional para suporte e operação.

## Registro de atualização

| Data | Atualização |
|---|---|
| 21/12/2026 | Adicionados **Kill-Switch Global A0** (`GET`/`PUT /api/v1/bots/kill-switch` + cartão em `/configuracoes`), **Limpeza de Retenção LGPD** (`POST /api/v1/bots/retention/purge`), **Auditoria Correlacionada** (`X-Request-ID` / `correlation_id` + coluna CSV), **Versionamento de Documentos no Cérebro** (`wiki_page_versions`, `GET .../versions`, `POST .../restore` + drawer *Histórico* em `/cerebro`) e encaminhamento `POST` + cookies no proxy `/api/workspace`. |
| 20/12/2026 | Adicionadas exportação oficial de rascunhos em **Word (`.docx`)** e **Markdown (`.md`)** (`document_export.py`, `GET /api/v1/bots/drafts/{id}/export`, repasse binário no proxy `/api/bots`), execução real de rotinas no servidor (`POST /api/v1/bots/routines/run` + auditoria `"Rotina A0"`), persistência da personalização do rail no `localStorage`, popover **Personalizar** e novo layout de **Configurações** com sub-abas segmentadas e cartões *hairline*. |
| 20/12/2026 | Adicionadas tela **Início** do HUB com 3 banners 3D rotativos do setor público e mascotes animados com braços (`hub-home-view.tsx`, `bot-avatar.tsx`), inicializador local de 1 clique (`dev.ps1`, `iniciar-local.bat`), configuração do provedor de IA com chave cifrada e teste ao vivo em `/configuracoes`, avatares animados padronizados em `/time`/`/filas`/`Rotinas`/`Skills` e suíte E2E Playwright + job `e2e-smoke` no CI. |
| 19/12/2026 | Adicionada ingestão de `.pdf`/`.docx`/`.md`/`.txt` com RAG vetorial (`rag_vectors.py`, suporte `pgvector` + fallback cosseno, `POST /api/v1/workspace/wiki/upload`), upload com feedback em `/cerebro`, sincronização persistente do catálogo de Bots/Skills/Rotinas (`/api/bots/catalog`) e pipeline de CI (`.github/workflows/ci.yml`). |
| 19/12/2026 | Adicionados isolamento multi-unidade (`org_unit` / `scopedUnit` em rascunhos, filas e busca), persistência de catálogo customizado (`GET`/`PUT /api/v1/bots/catalog` em `bot_catalog_store`) e fluxo configurável de **SSO / OIDC** (`GET /api/v1/auth/oidc/config|start|callback`, redirecionamento `302` no proxy `/api/auth` e bloco SSO + selos RBAC em `/login`). |
| 19/12/2026 | Adicionada busca global `Ctrl+K` / `Cmd+K` no HUB (`global-search-modal.tsx` + `GET /api/v1/workspace/search` em Wiki, Filas e Salas) e criados o runbook operacional (`docs/operations/runbook-operacao-piloto.md`) e o checklist de aceite institucional (`docs/operations/checklist-aceite-piloto.md`). |
| 19/12/2026 | Adicionados controle de acesso RBAC por perfil (`permissions` em `/api/v1/auth/*`, `require_permission` em configurações e conectores, banner e bloqueio visual em `/configuracoes`) e módulo de observabilidade/telemetria (`metrics.py`, `GET /api/v1/metrics`, `GET /api/v1/metrics/prometheus`, proxy `/api/metrics` e aba **Observabilidade & Telemetria**). |
| 19/12/2026 | Adicionadas criptografia em repouso para segredos de conectores (`crypto.py`, `CONNECTOR_SECRET_KEY`), suíte formal de avaliação sintética A0/LGPD com 10 casos (`eval_suite.py`, `GET /api/v1/bots/eval-report`), painel **Avaliação A0 & Conformidade** (exportação JSON/Markdown) e exportação **CSV** na Trilha de Auditoria em `/configuracoes`. |
| 19/12/2026 | Adicionadas autenticação local com sessão no servidor (`/login`, `/api/v1/auth`, cookie `HttpOnly` + auditoria nominal do revisor) e consultas públicas ao vivo somente leitura (A0) ao PNCP e Compras.gov.br (`public_tools.py`) integradas ao chat `/bots` com exibição de status, itens retornados e trilha `"Consulta Pública A0"`. |
| 19/12/2026 | Vídeo contínuo sem som aplicado à seção de equipe (`agent-team.tsx`). Criado o hub interno completo em modo protótipo local (`/bots`, `/cerebro`, `/filas`, `/time` e `/configuracoes`) com Wiki em 2 painéis, grafo, lixeira, filas de triagem, salas colaborativas com `@Bot`, CRUDs de governança e auditoria JSON. Validado com `typecheck`, `lint` e `next build`. |
| 18/12/2026 | Página inicial evoluída com design system tátil 3D, alternância claro/escuro, prévia interativa com aprovação humana simulada, abas de recursos, bento de governança, marquee com pausa, presets na triagem (incluindo pedido ambíguo) e FAQ. Validada com `lint:web`, `typecheck:web` e `build:web`. |
| 18/12/2026 | Adicionada demonstração local do fluxo de triagem: exemplo sintético, regra demonstrativa, rascunho editável e revisão. Não usa IA nem persiste dados. |
| 18/12/2026 | Página inicial redesenhada para o serviço público, com navegação, chamada principal, prévia de painel e acesso à demonstração. Conferida em viewport desktop e móvel. |
| 18/12/2026 | Composição ampliada após retorno visual: ilustração original do serviço público, prévia de conversa do agente e seções de capacidades e fluxo. |
| 18/12/2026 | Nova composição conferida em desktop e celular; cabeçalho permanece visível durante a rolagem. |
| 18/12/2026 | Adicionada seção animada com seis papéis de agentes públicos e exemplos de tarefa, logo abaixo do banner. |
| 18/12/2026 | Composição da equipe refeita a partir da referência enviada: ilustração panorâmica 3D original, fluxo entre estações e papéis identificados abaixo da cena. |
| 18/12/2026 | Caso de uso inicial selecionado e registro de descoberta criado; fase 0 em preparação, ainda sem validação institucional. |
| 18/12/2026 | Desenvolvimento e testes do protótipo com informações públicas e solicitações sintéticas seguem sem dependência de aprovação institucional. Integração e operação oficial ficam para eventual etapa posterior. |
| 18/12/2026 | Status inicial consolidado a partir do código, configuração e documentação presentes no repositório. Nenhuma execução de testes foi realizada para esta atualização. |

## Referências

- [README e instruções de desenvolvimento](../README.md)
- [Requisitos do produto](product/requisitos-plataforma-agentes-orgaos-publicos.md)
- [Arquitetura-alvo](architecture/arquitetura-alvo-plataforma-agentes-setor-publico.md)
- [Roadmap do MVP e validação](roadmap/roadmap-mvp-validacao-orgaos-publicos.md)
