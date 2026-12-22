# Cotegov Agents v1.6

Plataforma de **IA governada em modo assistido para o serviço público brasileiro**, com fontes institucionais rastreáveis, proteção de dados pessoais (LGPD), revisão humana obrigatória e trilha de auditoria verificável.

> **Plataforma v1.6:** agentes de IA governados com configuração multi-provedor, proteção LGPD, revisão humana, integrações internas e pacote de implantação em produção. Consulte [Status do projeto](docs/status-projeto.md) e o [Guia de implantação em produção](docs/operations/deploy-producao.md) para o estado operacional documentado.

## Visão geral

O **Cotegov Agents** apoia servidores públicos na triagem de demandas, pesquisa de normas internas, análise de documentos e redação de rascunhos oficiais. Toda execução opera sob governança **Nível A0** (sem publicação ou escrita automática em sistemas externos), com bloqueio de ações decisórias, mascaramento de CPF, citações de fontes e aprovação humana antes de qualquer encaminhamento oficial.

## Principais capacidades (v1.6)

- **HUB e galeria de agentes prontos:** acesso aos agentes públicos e modelos oficiais, com busca global (`Ctrl+K`) e central de notificações.
- **Criação conversacional de agentes e equipes pelo chat:** crie um agente especializado ou monte uma equipe completa em linguagem natural direto na conversa, com ativação em 1 clique.
- **Análise de editais e planilhas (`.pdf`, `.docx`, `.xlsx`):** leitura estruturada de editais, termos de referência e planilhas orçamentárias no chat, com menu contextual de fontes do Cérebro no clipe de anexo e visão transparente **Ver detalhes**.
- **Modelos Oficiais (Lei nº 14.133/2021):** biblioteca guiada de documentos de compras e gestão pública com exportação em `.docx` e `.md`.
- **Cofre de IA multi-provedor:** configuração central de provedores e credenciais protegidas, com seleção de provedor e modelo por agente e trava local LGPD para impedir chamadas externas.
- **Chat governado:** respostas em streaming token a token, controle para parar a resposta e memória isolada por agente com mascaramento de CPF.
- **Voz em português brasileiro (`pt-BR`):** leitura de respostas do chat.
- **Cérebro institucional com busca inteligente e versionamento:** base de conhecimento (`/cerebro`) com upload de `.pdf`, `.docx`, `.xlsx`, `.md` e `.txt`, busca semântica (`pgvector` + fallback local) e histórico de versões com restauração.
- **Filas de triagem (Kanban + CSV):** acompanhamento de solicitações por status e SLA, revisão humana de rascunhos com comparador de alterações e exportação em `.csv`.
- **Time colaborativo com Atas (`.md`):** salas temáticas com menção `@Bot`, mensagens diretas e exportação de atas em Markdown.
- **Integração Chat ↔ Cérebro/Filas/Time:** agentes podem consultar conhecimento institucional e apoiar fluxos de triagem e colaboração.
- **19 conectores cifrados + consultas públicas:** integrações institucionais (Cotegov, RepactuaGov, PNCP, Compras.gov.br, Google Workspace, Microsoft 365, Telegram, WhatsApp Business, HTTP/MCP) com segredos cifrados em repouso no servidor.
- **Governança, auditoria e segurança:** Painel Executivo com relatório PDF imprimível, **Pacote de Auditoria (`.zip` com manifesto SHA-256)**, **Pausa de Emergência da IA**, retenção LGPD, controle de acesso **RBAC** por unidade e **SSO OIDC** (Gov.br, Keycloak, Microsoft Entra ID).
- **Pacote de produção:** Compose de produção em `docker-compose.prod.yml`, proxy TLS em `deploy/Caddyfile` e backup PostgreSQL em `scripts/backup-postgres.sh`.

## Inicialização rápida local (1 clique ou 1 comando)

Para iniciar o ambiente local rapidamente no Windows (cria `.env`, `.venv` e `node_modules` automaticamente, sobe PostgreSQL se o Docker Desktop estiver aberto ou usa fallback em memória, e inicia API + Web):

- **1 duplo clique:** execute [`iniciar-local.bat`](iniciar-local.bat) na raiz do projeto.
- **1 comando no terminal:**

```powershell
npm run dev
```

Para encerrar, pressione `Ctrl+C`, clique em [`parar-local.bat`](parar-local.bat) ou execute `npm run dev:stop`.  
Consulte todos os detalhes e opções em [Start-local.md](Start-local.md).

## Executar com Docker Compose

Requisitos: Docker com Compose e portas locais `53000`, `55432` e `8000` disponíveis.

```powershell
Copy-Item .env.example .env
docker compose up --build
```

- **Aplicação Web:** <http://localhost:53000>
- **Documentação OpenAPI:** <http://localhost:8000/docs>
- **Liveness da API:** <http://localhost:8000/health>
- **Readiness da API e PostgreSQL:** <http://localhost:8000/ready>

Para encerrar preservando os dados do PostgreSQL, use `Ctrl+C` e depois `docker compose down`. As credenciais de `.env.example` são exclusivas para desenvolvimento local — para ambientes institucionais, siga o [Guia de implantação em produção](docs/operations/deploy-producao.md).

## Validação local

```powershell
npm run lint:web
npm run typecheck:web
npm run build:web
python -m pytest apps/api/tests
```

## Documentação

### Operação e implantação
- [Guia de inicialização local](Start-local.md)
- [Status do projeto](docs/status-projeto.md)
- [Guia de implantação em produção](docs/operations/deploy-producao.md)
- [Runbook de operação do piloto](docs/operations/runbook-operacao-piloto.md)
- [Checklist de aceite institucional do piloto](docs/operations/checklist-aceite-piloto.md)
- [Guia de testes E2E e fumaça](docs/operations/testes-e2e.md)

### Produto e arquitetura
- [Descoberta do MVP — triagem interna e rascunho](docs/product/descoberta-mvp-triagem.md)
- [Requisitos do produto](docs/product/requisitos-plataforma-agentes-orgaos-publicos.md)
- [Arquitetura de referência](docs/architecture/arquitetura-alvo-plataforma-agentes-setor-publico.md)
- [Stack recomendada](docs/architecture/stack-recomendada-cotegov-agents.md)
- [Roadmap do MVP e validação](docs/roadmap/roadmap-mvp-validacao-orgaos-publicos.md)

## Estrutura do repositório

```text
apps/
  api/           API FastAPI, motor governado de IA, conectores, auditoria e testes
  web/           Console Next.js/TypeScript, HUB interno e testes E2E
docs/
  architecture/  Arquitetura e decisões técnicas
  operations/    Implantação em produção, runbook, aceite do piloto e testes E2E
  product/       Requisitos e descoberta do MVP
  roadmap/       Fases do MVP e critérios de validação
dev.ps1          Orquestrador local (Windows PowerShell)
iniciar-local.bat / parar-local.bat
docker-compose.yml
```

Arquivos de trabalho locais não versionados ficam em `.local/` (ignorado pelo Git).
