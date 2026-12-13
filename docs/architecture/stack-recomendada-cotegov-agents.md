# Stack recomendada para o CotegovAgents

**Versão:** 1.0 — 13 de dezembro de 2026<br>
**Escopo:** recomendação técnica para o MVP e para a evolução da plataforma de agentes do Cotegov, baseada nos levantamentos funcionais do SquadOS, nos requisitos para órgãos públicos brasileiros, na arquitetura-alvo e no roadmap A0–A1.<br>
**Natureza:** decisão de referência; não substitui threat model, validação jurídica, testes de carga, análise de soberania ou seleção contratual de provedores.

## 1. Decisão executiva

Recomenda-se uma plataforma **Python + TypeScript, modular, orientada a PostgreSQL, com execução durável, gateway de modelos, RAG com ACL e políticas explícitas**.

A stack deve começar simples — poucos serviços e um monólito modular — mas com fronteiras que permitam separar posteriormente Policy, Tool Gateway, Runtime e Audit Ledger. O MVP não precisa começar com dezenas de microsserviços nem com um framework autônomo de agentes; precisa começar com controle, evidência, revisão humana e reversibilidade.

### Stack-base recomendada

| Camada | Escolha recomendada | Papel |
|---|---|---|
| Interface web | **Next.js + React + TypeScript** | Console administrativo, fila de revisão, catálogo, casos e dashboards acessíveis. |
| API e domínio | **Python + FastAPI + Pydantic** | APIs, casos, catálogo, políticas de aplicação, ingestão e integração com modelos. |
| Persistência transacional | **PostgreSQL** | Tenants, agentes, versões, casos, runs, aprovações, auditoria de metadados e outbox. Usar RLS como defesa adicional, não como único controle. |
| Busca vetorial inicial | **pgvector no PostgreSQL** | Embeddings e busca híbrida em escala inicial, com filtros por órgão, unidade, classificação, finalidade e vigência. |
| Arquivos e evidências | **Object Storage S3-compatível**; no GCP, **Cloud Storage** | Documentos originais, versões, exports, artefatos e evidências com retenção e integridade. |
| Workflows duráveis | **Temporal** | Runs longos, espera por aprovação, retries, cancelamento, retomada, timeouts e execução pai/filho. |
| Identidade | **OIDC/SAML do órgão**; **Keycloak** como broker ou fallback controlado | SSO, MFA, grupos, federação e ciclo de vida. Não criar identidade paralela quando o órgão já possuir IdP. |
| Autorização | **RBAC + ABAC**, com PDP separado; **OPA/Rego** como opção de implementação | Decisões por usuário, órgão, unidade, finalidade, classificação, risco, horário, ferramenta e aprovação. |
| Gateway de modelos | **Serviço próprio com adaptadores OpenAI-compatible**, sem chamadas diretas do domínio a provedores | Quotas, localização, fallback, custo, redaction, allowlist de modelos, avaliação e troca de fornecedor. |
| Runtime de agentes | **Orquestração própria de passos tipados**, com Pydantic; framework de agente apenas onde agregar valor | Limitar autonomia, tool calls, orçamento, contexto, fontes e evidências. Evitar autonomia implícita. |
| Documentos | **PyMuPDF + Apache Tika**; **OCRmyPDF/Tesseract** quando necessário | Extração, normalização, OCR, checksum, metadados e preservação da versão original. |
| Mensageria inicial | **Temporal + outbox transacional** | Evitar Redis/RabbitMQ no MVP sem necessidade. Introduzir broker separado somente quando houver requisito comprovado. |
| Observabilidade | **OpenTelemetry + Prometheus + Grafana + Loki/Tempo** ou serviço equivalente | Traces, métricas, logs minimizados, SLO, custo, fila e incidentes. |
| Auditoria | **Audit Ledger append-only** em PostgreSQL + objeto WORM/retention lock conforme exigência | Evidências, hashes, correlação, decisões humanas, políticas e efeitos externos. Separar do log operacional. |
| Segredos e chaves | **Secret Manager/KMS do ambiente**; no GCP, Secret Manager + Cloud KMS | Nunca persistir tokens em prompts, payloads, logs ou banco de negócio. |
| CI/CD e segurança | **GitHub Actions ou GitLab CI + OCI containers + Trivy/SCA/SAST/DAST** | Build reproduzível, SBOM, assinatura, scans e promoção por ambiente. |
| Implantação | **Kubernetes para portabilidade**; Cloud Run/GKE no GCP para o piloto conforme requisito operacional | Permitir SaaS dedicado, nuvem híbrida, cluster institucional ou on-premises sem reescrever o domínio. |

## 2. Por que esta combinação

### 2.1 Python no domínio de IA e documentos

Python concentra bibliotecas maduras para processamento documental, avaliação, RAG, OCR, integrações com modelos e testes de qualidade. FastAPI e Pydantic fornecem contratos tipados e validação adequada para APIs e tool calls. O domínio deve ser organizado em módulos — não em notebooks nem em chamadas espalhadas pelo código.

### 2.2 TypeScript no console e nos contratos de experiência

O CotegovAgents terá telas de catálogo, revisão, fontes, aprovações, incidentes e evidências. TypeScript reduz inconsistências entre API e interface; Next.js permite entregar um console web único sem criar, no início, um aplicativo separado.

A acessibilidade deve ser requisito de aceitação: navegação por teclado, foco, leitor de tela, contraste, mensagens claras, identificação de automação e canal manual alternativo.

### 2.3 PostgreSQL como núcleo do MVP

PostgreSQL evita a fragmentação precoce entre banco relacional, banco de vetores e vários serviços de estado. Deve conter `org_id`, classificação, finalidade, retenção e versão nas entidades de negócio. RLS pode funcionar como defesa adicional de isolamento; proprietários e papéis com `BYPASSRLS` podem contornar RLS, portanto a aplicação deve usar papéis separados, testes de isolamento e consultas parametrizadas.

O pgvector é adequado ao início enquanto o corpus e a concorrência forem compatíveis com PostgreSQL. A migração para mecanismo de busca dedicado deve ocorrer apenas após medir volume, latência, filtros e custo — não por preferência arquitetural.

### 2.4 Temporal para execução durável

O produto analisado expõe espera, retomada, estados, retries, runs pai/filho e aprovação. Temporal é a escolha recomendada para esse comportamento porque workflows duráveis preservam estado e progresso, incluindo timers, atividades, mensagens e retomada após falhas. A aprovação humana pode ser modelada como espera durável, sem manter processo web ou worker bloqueado.

No MVP, Temporal deve orquestrar apenas fluxos explícitos: ingestão, recuperação, análise, revisão, exportação e cancelamento. Não deve ser usado para esconder decisões de negócio dentro de prompts.

### 2.5 OIDC/SAML e políticas separadas

O sistema deve federar a identidade institucional. Keycloak é uma opção quando for necessário broker, realm dedicado, integração OIDC/SAML ou ambiente controlado.

Autenticação não substitui autorização. O PDP precisa considerar contexto e classificação. O backend deve aplicar PEP em cada fronteira: API, consulta documental, memória, tool gateway, exportação, suporte e auditoria.

### 2.6 OpenTelemetry desde o primeiro serviço

A plataforma precisa correlacionar `request → case → run → step → policy → model → tool → approval → audit`. OpenTelemetry oferece sinais para métricas, logs e traces, permitindo uma convenção de telemetria comum sem acoplar o domínio a um fornecedor de observabilidade.

Logs não são o ledger de auditoria. Logs devem ser minimizados e classificados; o ledger deve preservar a evidência necessária de forma append-only, com retenção e acesso controlados.

## 3. Arquitetura de implantação do MVP

```text
[Next.js / console acessível]
              |
       [FastAPI / BFF + API]
              |
 [IAM]--[Policy Service]--[Case/Review modules]
              |
       [PostgreSQL + pgvector]
        /          |          \
 [Temporal]   [Object Store]  [Audit Ledger]
     |             |              |
 [Workers]   [Document/OCR]  [WORM/export]
     |
 [Model Gateway]----[Provedores aprovados]
     |
 [Tool Gateway]----[somente leitura no MVP]

[OpenTelemetry] atravessa todos os componentes
[Secret Manager/KMS] protege credenciais e chaves
```

### Serviços iniciais

1. **`web`** — console Next.js.
2. **`api`** — FastAPI, domínio e APIs versionadas.
3. **`worker`** — atividades Temporal para ingestão, RAG, análise, avaliação e exportação.
4. **`policy`** — módulo de decisão de política; pode começar dentro do monólito com contrato independente.
5. **`model-gateway`** — adaptadores, quotas, redaction, custos e fallback.
6. **`tool-gateway`** — catálogo, schemas, allowlist e execução de leitura; sem comando arbitrário.
7. **`audit`** — escrita de eventos e exportação de evidências.
8. **`postgres`**, **object storage**, **Temporal** e **observabilidade** como dependências operacionais.

No início, `api`, `policy`, `model-gateway` e `audit` podem compartilhar um repositório e um processo, desde que os módulos tenham contratos e testes próprios. As fronteiras de segurança devem ser extraídas para implantação independente quando a criticidade, escala ou auditoria exigir.

## 4. Modelo de dados mínimo

Entidades obrigatórias:

- `organization`, `unit`, `principal`, `role`, `purpose`, `retention_policy`;
- `agent`, `agent_version`, `model_provider`, `model_policy`;
- `tool`, `tool_grant`, `credential_reference`;
- `knowledge_source`, `knowledge_version`, `knowledge_chunk`;
- `case`, `run`, `step`, `approval`, `action`;
- `audit_event`, `incident`, `evaluation`, `export_job`.

Regras:

- `org_id` obrigatório em cada entidade de negócio;
- checksum em versões de agente, prompt, modelo lógico, fonte e exportação;
- classificação e finalidade herdadas por embeddings e artefatos derivados;
- segredos somente por referência temporária ao cofre;
- conteúdo integral separado de eventos de auditoria minimizados;
- nenhuma versão publicada sem proprietário, risco, aprovação, data de revisão e rollback.

## 5. Stack por fase

### Fase 0 — desenho e prova de arquitetura

- Python/FastAPI, PostgreSQL, object storage e console mínimo;
- dados sintéticos ou desidentificados;
- contrato de `org_id`, classificação, finalidade e correlação;
- avaliação offline versionada;
- sem integração com sistema oficial e sem ação externa.

### Fase 1 — PoC offline

- PyMuPDF/Tika/OCR quando necessário;
- pgvector com filtros de ACL e vigência;
- gateway de modelo com um provedor aprovado e um caminho de fallback;
- conjunto de testes de recuperação, citações, abstinência, prompt injection e custo;
- Temporal pode ser introduzido aqui para testar revisão e retomada.

### Fase 2 — MVP assistido

- OIDC institucional ou Keycloak em ambiente controlado;
- fila de revisão humana;
- Temporal para runs duráveis;
- ledger de auditoria, exportação e rollback;
- OpenTelemetry, dashboards, alertas e modo manual;
- tool gateway somente leitura e sem escrita em sistemas oficiais.

### Fase 3 — piloto controlado

- dados reais autorizados de uma unidade;
- isolamento testado em tenant, cache, embeddings, logs, backups e exports;
- SLO, runbooks, suporte e procedimento de incidente;
- modelo alternativo testado e orçamento por caso.

### Fases posteriores

- broker de mensagens separado somente com evidência de necessidade;
- OpenSearch ou mecanismo equivalente se PostgreSQL não atingir filtros/latência;
- cluster dedicado, KMS dedicado, runtime/modelo local e rede privada para dados críticos;
- Tool Gateway com ações A2 somente após idempotência, confirmação, rollback e aprovação formal.

## 6. O que não recomendar agora

- **Microserviços desde o primeiro commit:** aumentam custo operacional antes de existir escala comprovada.
- **LangChain/LangGraph como núcleo de governança:** podem ser usados pontualmente, mas o domínio não deve depender de abstrações que ocultem política, evidência ou estado.
- **Redis como fonte de verdade:** cache e locks não substituem estado durável, auditoria ou workflow.
- **Vector database separado no MVP:** aumenta superfície de isolamento; começar com pgvector e medir.
- **Chamadas diretas a OpenAI, Gemini ou outro provedor no domínio:** impedem quotas, redaction, avaliação e troca controlada.
- **Agente com acesso genérico a HTTP/MCP:** toda ferramenta deve ser catalogada, tipada, allowlisted, classificada e auditada.
- **Memória conversacional implícita:** memória deve ter finalidade, proprietário, retenção, ACL e exclusão verificável.
- **RPA, SQL arbitrário e escrita automática no MVP:** manter autonomia A0–A1.
- **SaaS externo como premissa de arquitetura:** o domínio deve continuar implantável em nuvem dedicada, híbrida ou ambiente institucional.

## 7. Requisitos de engenharia

### Repositório e contratos

- monorepo inicial: `apps/web`, `apps/api`, `workers`, `packages/contracts`, `infra`, `evals`, `docs`;
- OpenAPI gerada a partir dos contratos FastAPI;
- schemas de eventos versionados;
- migrations revisáveis;
- ADR para decisões de segurança, dados, modelos e implantação;
- fixtures sintéticas por órgão e classificação.

### Qualidade e segurança

- testes unitários, integração, contrato e isolamento;
- testes adversariais para prompt injection, exfiltração, SSRF, upload e tool call;
- SAST, SCA, secrets scan, DAST e SBOM;
- imagens OCI imutáveis e promoção entre ambientes;
- cobertura específica para `org_id`, classificação, retenção, aprovação e rollback;
- testes de restauração e exportação antes do piloto.

### Convenções de execução

Cada execução deve devolver, no mínimo:

```json
{
  "correlation_id": "...",
  "org_id": "...",
  "agent_version_id": "...",
  "model_policy_id": "...",
  "source_versions": ["..."],
  "policy_decisions": ["..."],
  "approval_id": "...",
  "risk_tier": "...",
  "cost": {"input_tokens": 0, "output_tokens": 0},
  "state": "draft|waiting_review|approved|rejected|failed"
}
```

O exemplo é contratual e ilustrativo; valores reais, conteúdo pessoal e segredos não devem aparecer em logs de diagnóstico.

## 8. Critérios para confirmar a stack

A escolha deve ser considerada aprovada para o MVP somente se a implementação demonstrar:

1. consulta e rascunho A0–A1 sem publicação ou escrita automática;
2. fontes versionadas, filtradas por ACL, classificação, finalidade e vigência;
3. revisão humana editável, rejeitável e transferível;
4. execução reconstituível por `correlation_id`;
5. isolamento testado entre órgãos, unidades, embeddings, caches, logs, backups e exports;
6. troca de modelo por configuração do gateway, sem reescrever o domínio;
7. quotas, orçamento, timeout e fallback manual;
8. exportação, rollback, cancelamento e restauração exercitados;
9. nenhuma credencial em prompt, banco de negócio ou log;
10. acessibilidade sem bloqueios críticos no fluxo de revisão;
11. CI/CD com testes de segurança e artefatos rastreáveis;
12. custo e operação compatíveis com a equipe responsável.

## 9. Recomendação final

Para o CotegovAgents, a melhor relação entre governança, velocidade e portabilidade é:

> **Next.js/TypeScript no console; FastAPI/Python no domínio de agentes e documentos; PostgreSQL + pgvector como núcleo de dados; object storage para documentos; Temporal para workflows duráveis; OIDC/SAML com Keycloak apenas quando necessário; RBAC + ABAC com PDP explícito; gateway próprio de modelos e ferramentas; OpenTelemetry para telemetria; ledger de auditoria separado; containers OCI e implantação Kubernetes/Cloud Run/GKE conforme o ambiente.**

A decisão arquitetural central é manter a plataforma **modular e governada**, não maximizar o número de frameworks de IA. O MVP deve entregar triagem e rascunho assistidos, em A0–A1, com fontes institucionais, aprovação humana, isolamento por órgão e operação manual segura. Somente evidência dos pilotos deve justificar microserviços, broker dedicado, busca separada, ações A2 ou maior autonomia.

## Fontes técnicas consultadas

- Temporal — Durable Execution e AI: https://docs.temporal.io/durable-execution e https://docs.temporal.io/ai
- PostgreSQL — Row Security Policies: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- Keycloak — securing applications with OIDC/SAML: https://www.keycloak.org/securing-apps/overview
- OpenTelemetry — Signals: https://opentelemetry.io/docs/concepts/signals/

## Insumos do projeto

- [Análise do SquadOS](../research/analise-squados-rea-setor-publico.md)
- [Arquitetura-alvo](arquitetura-alvo-plataforma-agentes-setor-publico.md)
- [Roadmap do MVP](../roadmap/roadmap-mvp-validacao-orgaos-publicos.md)
- [Requisitos da plataforma](../product/requisitos-plataforma-agentes-orgaos-publicos.md)
