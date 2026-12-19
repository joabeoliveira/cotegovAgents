# Cotegov Agents

Plataforma em desenvolvimento para apoiar órgãos públicos brasileiros com
agentes de IA governados, auditáveis e supervisionados por pessoas.

## Status

Scaffold executável iniciado com Next.js/TypeScript, FastAPI/Python e
PostgreSQL + pgvector. Ainda não há autenticação, dados de negócio ou integração
com sistemas institucionais.

## Escopo inicial

O MVP proposto é a triagem assistida e elaboração de rascunhos internos com
fontes institucionais controladas. O agente pode resumir, sugerir classificação
e encaminhamento e preparar rascunhos; uma pessoa revisa qualquer saída antes
de publicação ou ação externa. Decisões administrativas de alto impacto ficam
fora da autonomia do agente.

## Princípios

- Política, finalidade e classificação dos dados antes de chamadas a modelos ou
  ferramentas.
- Acesso mínimo e isolamento entre órgãos, unidades e ambientes.
- Fontes e versões rastreáveis, evidências por execução e revisão humana por
  risco.
- Falha segura, operação manual e reversibilidade.
- Portabilidade de dados e configurações e possibilidade de trocar provedores.

## Documentação

- [Status do projeto](docs/status-projeto.md)
- [Descoberta do MVP — triagem interna e rascunho](docs/product/descoberta-mvp-triagem.md)
- [Requisitos do produto](docs/product/requisitos-plataforma-agentes-orgaos-publicos.md)
- [Arquitetura de referência](docs/architecture/arquitetura-alvo-plataforma-agentes-setor-publico.md)
- [Stack recomendada](docs/architecture/stack-recomendada-cotegov-agents.md)
- [Roadmap do MVP e validação](docs/roadmap/roadmap-mvp-validacao-orgaos-publicos.md)
- [Análise funcional de referência](docs/research/analise-squados-rea-setor-publico.md)
- [Mapa público de arquitetura de referência](docs/research/relatorio-squados-arquitetura.md)

## Executar com Docker

Para os passos completos da primeira execução, inicializações seguintes, modo híbrido e solução de problemas, consulte o [guia de inicialização local](Start-local.md).

Requisitos: Docker com Compose e portas locais `53000`, `55432` e `8000`
disponíveis.

```powershell
Copy-Item .env.example .env
docker compose up --build
```

- Web: http://localhost:53000
- Documentação OpenAPI: http://localhost:8000/docs
- Liveness da API: http://localhost:8000/health
- Readiness da API e PostgreSQL: http://localhost:8000/ready

Para encerrar, use `Ctrl+C` e depois `docker compose down`. O volume local do
PostgreSQL é mantido; não use `docker compose down -v` se quiser preservar os
dados de desenvolvimento.

As credenciais do `.env.example` são somente para desenvolvimento local. Não as
use em ambientes compartilhados ou de produção.

## Desenvolvimento sem container

Com o PostgreSQL iniciado via `docker compose up db`, instale as dependências
JavaScript e execute o frontend:

```powershell
npm install
npm run dev:web
```

Em outro terminal, instale e inicie a API:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e "apps/api[dev]"
python -m uvicorn cotegov_api.main:app --reload --port 8000
```

Para validar o código:

```powershell
npm run lint:web
npm run typecheck:web
npm run build:web
python -m pytest apps/api/tests
```

## Estrutura

```text
apps/
  api/           API FastAPI, configuração e testes
  web/           console Next.js
docs/
  architecture/  arquitetura e decisões técnicas
  product/       requisitos do produto
  research/      levantamentos e referências
  roadmap/       fases do MVP e validação
docker-compose.yml
```

Arquivos de trabalho locais e não destinados ao compartilhamento ficam em
`.local/`, diretório ignorado pelo Git.
