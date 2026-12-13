# Arquitetura-alvo de referência para uma plataforma brasileira de agentes em órgãos públicos

**Versão:** 1.0 — 13 de dezembro de 2026  
**Natureza:** proposta de referência; não é laudo de conformidade nem especificação definitiva de contratação.

## 1. Premissas e objetivo

A arquitetura parte de dois insumos: (a) o levantamento preliminar de requisitos para órgãos públicos brasileiros e (b) o mapeamento exclusivamente público do SquadOS. O mapeamento do SquadOS descreve capacidades funcionais observáveis — agentes externos e internos, ferramentas, conhecimento, canais, automações, filas de execução, webhooks e permissões — mas não comprova sua topologia interna, garantias de isolamento, retenção, escalabilidade ou conformidade.[R2]

A proposta, portanto, **reaproveita conceitos funcionais**, mas define uma arquitetura original orientada por governança pública, proteção de dados, rastreabilidade, reversibilidade e segregação entre órgãos. Nenhuma capacidade do produto analisado deve ser considerada atendida sem evidência reproduzível por requisito.[R1]

### Princípios

1. **Humano responsável:** o agente recomenda ou executa tarefas delimitadas; não é autoridade final em atos que afetem direitos.
2. **Política antes do modelo:** finalidade, classificação, autorização, retenção e risco são avaliados antes da chamada ao modelo ou à ferramenta.
3. **Evidência por execução:** toda resposta e ação deve ser reconstituível sem registrar segredos desnecessários.
4. **Isolamento verificável:** tenant lógico por órgão; isolamento físico/chaves dedicadas para criticidade elevada.
5. **Modelo substituível:** o domínio não depende de um fornecedor específico de modelo, nuvem ou conector.
6. **Falha segura:** indisponibilidade do modelo deve degradar para revisão/manual, nunca para bypass de controles.
7. **Portabilidade e saída:** configurações, dados, logs e avaliações devem ser exportáveis em formatos documentados.

## 2. Capacidades reaproveitadas, modificadas e novas

| Capacidade observada/conceitual | Tratamento na arquitetura pública | Motivo |
|---|---|---|
| Separação entre agentes externos e bots internos | **Reaproveitar e ampliar** | Os riscos, dados, canais e níveis de autonomia são diferentes. |
| Editor modular de prompt, modelo, conhecimento, ferramentas e segurança | **Reaproveitar, com versionamento forte** | Cada publicação precisa apontar para uma versão imutável e aprovada. |
| Teste antes da conexão a canais | **Reaproveitar e tornar obrigatório** | Homologação deve usar dados sintéticos por padrão e indicar efeitos reais. |
| Caixas de entrada e roteamento humano/agente | **Reaproveitar, com regras públicas de atendimento** | Incluir acessibilidade, canal alternativo e transferência para servidor responsável. |
| Ferramentas nativas, HTTP, MCP e conectores | **Reaproveitar conceitualmente, restringir** | Cada ferramenta terá contrato tipado, escopo, classificação, quota, aprovação e conta técnica. |
| Base de conhecimento com histórico e permissões | **Reaproveitar, separar por classificação** | RAG deve filtrar por órgão, finalidade, unidade, classificação e vigência. |
| Automações event-driven, espera, retomada, runs pai/filho | **Reaproveitar, substituir por executor auditável** | Exigir idempotência, retries, dead letter, cancelamento e aprovação para efeitos externos. |
| Timeline de execução, custo e status | **Reaproveitar e expandir** | Incluir correlação, política aplicada, fonte, identidade, decisão humana e retenção arquivística. |
| Webhooks assinados e retentativas | **Reaproveitar, com gateway institucional** | Adicionar idempotência, allowlist, classificação e proibição de exfiltração. |
| Departamentos e compartilhamento por recurso | **Modificar para RBAC + ABAC** | Departamento sozinho não expressa órgão, finalidade, classificação, horário ou base legal. |
| Memória conversacional | **Modificar radicalmente** | Memória deve ser explícita, classificada, com prazo, proprietário, finalidade e exclusão verificável. |
| Observabilidade de aplicação | **Modificar para trilha probatória** | Logs técnicos não substituem auditoria imutável, retenção e acesso controlado. |
| Coordenação multiagente | **Criar com limites** | Delegação precisa de orçamento, grafo aprovado, identidades próprias e proibição de escalada de privilégio. |
| Registro de finalidade/base legal e avaliação de impacto | **Criar** | Requisito de governança e privacidade desde a concepção. |
| Classificação da informação e política de fluxo | **Criar** | Impede uso de dado em modelo, ferramenta ou ambiente incompatível. |
| Aprovação humana, dupla autorização e contestação | **Criar** | Necessário para ações sensíveis, efeitos jurídicos e direitos dos titulares. |
| Cofre de evidências, retenção arquivística e exportação | **Criar** | Permite prestação de contas, auditoria e saída contratual. |
| Catálogo de modelos/provedores e avaliação de qualidade | **Criar** | Evita lock-in e permite rollback, comparação e aprovação por caso de uso. |

## 3. Visão de contexto e limites de serviço

```text
[Usuário servidor / cidadão / sistema legado]
                 |
          [Canais e API Gateway]
                 |
 [IAM institucional + Policy Decision Point + Consentimento/Finalidade]
                 |
        [Orquestrador de casos e workflows]
          /          |              \
 [Atendimento] [Agentes internos] [Automação]
       |             |                |
       +-------------+----------------+
                     |
          [Runtime de agentes governado]
       /        |          |            \
 [RAG]   [Policy]   [Ferramentas]   [Modelo Gateway]
   |         |          |                 |
[Docs]   [Guardrails] [Legados]   [Provedores/modelos]
                     |
       [Aprovação humana / fila de revisão]
                     |
 [Ações externas autorizadas + protocolo/documento]
                     |
 [Eventos assinados / integração institucional]

Transversal a todos os blocos:
[Audit Ledger] [Observabilidade] [Gestão de chaves] [Catálogo/Governança]
[Isolamento por órgão] [Backup/DR] [Medição de custo]
```

### Limites de serviço

| Serviço | Responsabilidade | Não deve fazer |
|---|---|---|
| **Gateway de canais e APIs** | TLS, rate limit, validação de envelope, idempotência, correlação e roteamento inicial | Decidir autorização de negócio sozinho ou executar ferramenta diretamente |
| **IAM e federação** | SSO, MFA, ciclo de vida, grupos, atributos e sessões | Armazenar conteúdo de prompts ou documentos |
| **Policy Decision/Enforcement Point** | Avaliar órgão, identidade, finalidade, classificação, risco, horário, ferramenta e ação | Delegar decisão ao texto produzido pelo modelo |
| **Catálogo e governança** | Agentes, versões, modelos, ferramentas, bases, riscos, aprovações, revisões e responsáveis | Publicar uma versão sem gates de aprovação |
| **Orquestrador de casos** | Caso, workflow, SLA, estado, fila, espera, retry, cancelamento e escalonamento | Persistir segredos em payloads de execução |
| **Runtime de agentes** | Montar contexto permitido, chamar modelo, interpretar tool calls, aplicar limites e produzir evidências | Conceder privilégio que a identidade não possui |
| **Gateway de modelos** | Abstrair provedores, quotas, roteamento, fallback, custos, localização e política de dados | Enviar conteúdo classificado a provedor incompatível |
| **Conhecimento/RAG** | Ingestão, classificação, versionamento, indexação, recuperação filtrada e citações | Retornar fragmentos sem verificar ACL, vigência e classificação |
| **Tool Gateway** | Allowlist, schemas, sandbox, contas técnicas, confirmação, timeout, circuit breaker e idempotência | Executar comando arbitrário ou ocultar efeitos colaterais |
| **Aprovação humana** | Revisão, edição, rejeição, justificativa, dupla autorização e contestação | Ser substituída por um score automático em caso de alto impacto |
| **Integração/legados** | Adaptadores REST/SOAP/SFTP/filas/bancos/RPA assistida, reconciliação e retirada gradual | Compartilhar credenciais pessoais ou ignorar transação/reconciliação |
| **Auditoria e evidências** | Ledger append-only, hash/encadeamento, retenção, exportação e consultas autorizadas | Registrar conteúdo ilimitado ou dados pessoais sem minimização |
| **Observabilidade/SRE** | Métricas, logs técnicos, traces, alertas, SLO, custo e capacidade | Ser a única fonte de auditoria ou expor dados sensíveis em dashboards |

A separação é lógica no início, mas os serviços de maior risco — Policy, Tool Gateway, Audit Ledger e chaves — devem possuir fronteiras de implantação e administração independentes.

## 4. Modelo de dados de referência

O modelo deve ser orientado a eventos e versões, com identificadores globais não semânticos e `org_id` obrigatório em todas as entidades de negócio. Campos de conteúdo devem carregar classificação, finalidade e política de retenção.

```text
Organization(org_id, jurisdiction, classification_policy, key_ref, status)
Unit(unit_id, org_id, parent_id, name)
Principal(principal_id, org_id, type, identity_ref, attributes, status)
Role(role_id, org_id, permissions)
Purpose(purpose_id, org_id, description, legal_basis, retention_policy)
Agent(agent_id, org_id, kind, owner, purpose_id, risk_tier, status)
AgentVersion(agent_version_id, agent_id, prompt_ref, model_policy, toolset_ref,
             knowledge_scope, guardrails_ref, created_by, approved_at, checksum)
ModelProvider(provider_id, region, data_use_terms, capabilities, status)
Tool(tool_id, org_id, type, schema, effects, classification_limit, account_ref)
ToolGrant(grant_id, agent_version_id, tool_id, conditions, approval_level)
KnowledgeSource(source_id, org_id, owner, classification, validity, retention)
KnowledgeVersion(source_version_id, source_id, content_ref, checksum, effective_at)
KnowledgeChunk(chunk_id, source_version_id, embedding_ref, ACL, purpose_id)
Case(case_id, org_id, channel, subject_ref, classification, purpose_id, status)
Run(run_id, org_id, case_id, agent_version_id, parent_run_id, trigger, state,
    risk_score, budget, started_at, ended_at)
Step(step_id, run_id, sequence, type, input_ref, output_ref, policy_decision_ref,
     attempt, state, cost, started_at, ended_at)
Approval(approval_id, org_id, run_id/step_id, required_by_policy, approvers,
         decision, justification, decided_at)
Action(action_id, step_id, tool_id, idempotency_key, request_ref, result_ref,
       external_effect, confirmation_ref)
AuditEvent(event_id, org_id, correlation_id, actor, action, subject, classification,
           payload_digest, timestamp, previous_hash, retention_class)
Incident(incident_id, org_id, severity, detected_at, containment, notifications,
         evidence_refs, status)
Evaluation(eval_id, agent_version_id, dataset_ref, metrics, thresholds, verdict)
ExportJob(export_id, org_id, scope, requester, format, manifest_hash, status)
```

### Regras de dados

- Dados de órgãos diferentes nunca compartilham índices, caches ou namespaces sem uma política de compartilhamento explicitamente aprovada.
- Embeddings são dados derivados e herdam a classificação e as ACLs do conteúdo de origem.
- Prompts, respostas e traces completos ficam separados do ledger de auditoria; o ledger guarda referências, resumos minimizados e hashes quando o conteúdo integral não for necessário.
- Segredos, tokens e credenciais ficam em cofre; apenas referências de uso temporário entram no runtime.
- Toda alteração de configuração gera versão, autor, justificativa, diff, aprovação e checksum.

## 5. Execução e supervisão de agentes

### Pipeline de uma execução

1. **Entrada:** gateway valida identidade, órgão, canal, correlação, limite e classificação declarada.
2. **Enquadramento:** Policy Engine identifica finalidade, base legal, risco, retenção e necessidade de revisão.
3. **Contexto:** runtime recupera somente histórico, documentos e memória autorizados; aplica filtro de vigência e classificação.
4. **Planejamento limitado:** modelo recebe instruções e ferramentas permitidas, orçamento de tokens/tempo/custo e política de não ação.
5. **Tool call:** Tool Gateway valida schema, identidade técnica, condições, efeitos, idempotência e confirmação requerida.
6. **Supervisão:** ações de alto risco entram em fila humana; risco elevado, incerteza, conflito normativo ou dado sensível interrompem a autonomia.
7. **Execução:** adaptador chama o legado/provedor; registra request/response minimizados, tentativa, timeout e resultado.
8. **Resposta:** saída recebe citações, versão das fontes, incerteza, limitações e indicação clara de automação.
9. **Fechamento:** caso, run, custo, evidências, decisão humana e eventos são persistidos; documentos arquivísticos seguem protocolo e temporalidade.

### Níveis de autonomia

- **A0 — consulta:** sem escrita nem comunicação externa.
- **A1 — rascunho:** pode preparar resposta/documento; publicação exige humano.
- **A2 — operação reversível:** pode alterar dados ou abrir tarefa com confirmação e rollback.
- **A3 — execução controlada:** ações permitidas por política, com conta técnica, limites, logs e amostragem humana.
- **A4 — ato de alto impacto:** não automatizar como decisão final; agente apenas subsidia autoridade competente.

### Multiagente

A coordenação deve ser um grafo aprovado, não uma conversa sem limites. Cada subagente recebe identidade própria, escopo de dados, orçamento, timeout e conjunto de ferramentas. Delegação nunca amplia privilégios; o supervisor deve rejeitar ciclos, transferência de classificação e chamadas fora do grafo. Uma execução filha referencia o `parent_run_id` e herda a política mais restritiva.

## 6. Identidade, autorização e isolamento

### Autenticação

- Federação com diretório institucional (SAML/OIDC), MFA e ciclo de vida automático.
- Contas técnicas sem login interativo, escopo mínimo, rotação e expiração.
- Acesso privilegiado just-in-time, justificativa, aprovação e gravação da sessão administrativa.
- Cidadão/usuário externo separado da identidade interna; canais não devem conceder privilégios administrativos.

### Autorização

Usar **RBAC para funções** e **ABAC para contexto**. Uma decisão precisa considerar, no mínimo: `principal`, `org_id`, unidade, recurso, ação, finalidade, classificação, base legal, canal, localização, horário, risco e estado da aprovação. O PDP devolve `allow`, `deny` ou `step_up` com motivos e validade curta; o PEP aplica a decisão em cada fronteira.

### Isolamento por órgão

- **Padrão:** tenant lógico forte, namespaces separados, filtros obrigatórios e chaves por órgão em dados sensíveis.
- **Alto impacto:** banco, índice vetorial, fila, bucket, projeto de chaves e observabilidade dedicados.
- **Crítico/soberano:** cluster ou ambiente dedicado, rede privada, sem suporte administrativo fora da jurisdição autorizada.
- Suporte e operação usam dados sintéticos por padrão; acesso emergencial é temporário, aprovado e auditado.
- Backups, caches, filas, DLQ, índices, métricas e exports preservam `org_id` e classificação; testes de isolamento são gates de release.

## 7. Auditoria, privacidade e documentos

O ledger de auditoria deve ser append-only, com encadeamento criptográfico ou armazenamento WORM conforme a política arquivística. Cada evento correlaciona identidade, órgão, agente/versão, modelo, fontes, política aplicada, ferramentas, aprovação, efeito externo, custo e tempo. Conteúdo pessoal deve ser mascarado ou referenciado por digest quando a cópia integral não for necessária.

A plataforma deve manter inventário de tratamento, finalidade, base legal, categorias de titulares/dados, compartilhamentos, retenção, suboperadores e localização. Deve suportar atendimento de direitos, bloqueio, eliminação quando aplicável, incidentes, preservação de evidências e exportação. A retenção não pode ser definida apenas por conveniência operacional: saídas que constituam documentos arquivísticos seguem classificação, temporalidade e destinação do órgão.[R1]

## 8. Integrações e interoperabilidade

### Padrão de integração

- API REST/JSON e eventos versionados; OpenAPI e catálogo de schemas.
- Envelope com `event_id`, `correlation_id`, `org_id`, classificação, finalidade, timestamp, versão e assinatura.
- Idempotência obrigatória em comandos; outbox transacional para eventos; retries com backoff e DLQ.
- Webhooks de saída por gateway, com allowlist, mTLS ou assinatura, replay controlado e histórico.
- Filas internas com prioridade por criticidade, quota por órgão e isolamento de consumidores.

### Adaptadores

1. APIs governamentais e sistemas corporativos.
2. SOAP e arquivos/SFTP para legados.
3. Bancos somente por vistas/procedures autorizadas, preferencialmente leitura.
4. RPA/interface assistida apenas como exceção documentada, com conta técnica e reconciliação.
5. Provedores de modelos via Model Gateway, com localização e termos de uso avaliados.

A integração deve ser reversível: contrato de dados, versão, testes de contrato, sandbox, feature flag, circuit breaker e plano de retirada.

## 9. Observabilidade, qualidade e segurança

### Telemetria

- **Métricas:** latência, erro, fila, throughput, custo/token, quota, cache, recuperação, aprovação, rejeição, incidentes e SLO por órgão/caso.
- **Logs:** estruturados, minimizados, classificados e com correlação; nunca tokens ou dados completos por padrão.
- **Traces:** request → caso → run → step → policy → modelo → ferramenta → evento.
- **Dashboards:** operação, segurança, privacidade, qualidade, custos e prestação de contas com visões separadas.
- **Alertas:** vazamento entre tenants, chamada fora de allowlist, crescimento de DLQ, falha de backup, deriva de qualidade, custo anômalo e indisponibilidade.

### Qualidade de modelos e agentes

Cada versão passa por conjunto de avaliação versionado: factualidade, recuperação, citações, omissão, viés por subgrupo, robustez a prompt injection, uso indevido de ferramentas, acessibilidade, latência e custo. Mudança de modelo, prompt, fonte ou política exige reavaliação e rollback possível.

### Segurança

Defesa em profundidade: segmentação de rede, gestão de chaves, secrets manager, WAF/API security, hardening, SAST/DAST/SCA, sandbox para código, allowlist de egress, proteção contra SSRF, validação de arquivos, DLP, rate limiting, backups imutáveis e exercícios de restauração. Prompt injection é tratado como entrada não confiável; documentos recuperados não podem redefinir políticas do sistema.

## 10. Opções de implantação

| Opção | Quando usar | Vantagens | Custos/riscos |
|---|---|---|---|
| **SaaS multi-tenant soberano** | Casos de baixo/médio risco e vários órgãos | Menor operação local, atualizações centralizadas | Exige evidência forte de isolamento, localização, subcontratados e saída |
| **Nuvem dedicada por órgão** | Dados pessoais/sensíveis e integrações corporativas | Isolamento, chaves e rede dedicados | TCO e operação maiores; exige equipe/contrato bem definidos |
| **Nuvem privada/híbrida** | Legados internos e requisitos de soberania | Dados críticos permanecem controlados; modelos podem ser externos sob política | Complexidade de conectividade, latência e observabilidade |
| **On-premises/cluster institucional** | Ambientes críticos, conectividade restrita ou exigência de controle local | Máximo controle de dados e chaves | Capacidade limitada de modelos, atualização, GPU, DR e suporte |

A recomendação de referência é **híbrida por classificação**: control plane e catálogo podem ser compartilhados com isolamento forte; dados críticos, embeddings, auditoria sensível e runtime de ações podem ser dedicados. A decisão final depende de jurisdição, soberania, orçamento, criticidade e capacidade operacional.

## 11. Decisões arquiteturais e alternativas

### D1 — Modularidade com fronteiras de serviço
**Decisão:** começar com monólito modular ou poucos serviços bem delimitados, extraindo Policy, Tool Gateway, Audit e Runtime conforme criticidade/escala.  
**Justificativa:** microserviços prematuros aumentam superfície operacional; fronteiras lógicas preservam evolução e permitem isolamento físico posterior.  
**Alternativa:** microserviços desde o primeiro dia; usar apenas com equipe SRE madura e requisitos de escala comprovados.

### D2 — Event-driven com estado durável
**Decisão:** usar fila/event log e máquina de estados persistente para runs e workflows.  
**Justificativa:** esperas, retomadas, retries, runs pai/filho e operação manual exigem durabilidade.  
**Alternativa:** execução síncrona para consultas A0/A1 simples; não usar para automações longas.

### D3 — Gateway de modelos
**Decisão:** nenhum domínio chama diretamente um provedor.  
**Justificativa:** permite localização, fallback, quotas, custos, avaliação, bloqueio de treinamento e troca de fornecedor.  
**Alternativa:** provedor único por simplicidade; aceitável somente para piloto de baixo risco, com exportação e plano de saída.

### D4 — RAG com ACL e vigência
**Decisão:** indexação por órgão/classificação/finalidade, com filtros aplicados antes e depois da recuperação.  
**Justificativa:** embeddings também podem vazar informação; relevância textual não é autorização.  
**Alternativa:** busca exclusivamente documental sem embeddings em casos de alta restrição; maior custo operacional e menor flexibilidade.

### D5 — Aprovação por risco
**Decisão:** autonomia graduada A0–A4 e `step_up` para efeitos sensíveis.  
**Justificativa:** uma regra uniforme bloquearia usos triviais ou permitiria usos perigosos.  
**Alternativa:** revisão humana universal; mais segura, porém pode inviabilizar escala e gerar aprovação mecânica.

## 12. Riscos, dependências e mitigação

| Item | Impacto | Mitigação / dependência |
|---|---|---|
| Definição jurídica de finalidade, competência e base legal | Alto | Assessoria jurídica, encarregado, controlador e registro por caso de uso. |
| Classificação e temporalidade não definidas | Alto | Arquivo/gestão documental e política institucional antes da produção. |
| Vazamento entre órgãos por índice/cache/log | Alto | Namespaces/chaves dedicados, testes adversariais e revisão independente. |
| Prompt injection e exfiltração | Alto | Contexto não confiável, DLP, Tool Gateway, sandbox e testes contínuos. |
| Alucinação/fonte desatualizada | Alto | RAG versionado, citações, limiares, revisão e fallback humano. |
| Lock-in de modelo ou SaaS | Médio/alto | Gateway, formatos abertos, exportação, contrato de saída e provedor alternativo. |
| Custo imprevisível | Médio | Quotas, budgets por run, medição por órgão e alertas de pico. |
| Legados sem API/confiabilidade | Alto | Adaptadores, leitura preferencial, reconciliação, circuit breaker e plano de modernização. |
| Falta de equipe de operação | Alto | Implantação por fases, SLO realistas, runbooks, capacitação e suporte contratado. |
| Retenção conflitante entre privacidade e arquivo | Alto | Matriz de retenção aprovada por jurídico, encarregado e arquivo; legal hold. |
| Acessibilidade insuficiente | Médio/alto | Testes com pessoas com deficiência, WCAG/eMAG, canais não automatizados e aceite específico. |
| Dependência de conectividade/provedor externo | Médio/alto | Modelo local ou alternativo, cache controlado, modo degradado/manual e DR. |

### Dependências externas necessárias

- IdP institucional, diretório e MFA.
- Cofre de chaves e secrets manager.
- Serviço de filas/eventos e armazenamento durável.
- Repositório documental e política arquivística.
- Modelos/provedores aprovados e contratos de tratamento.
- Sistemas legados, APIs, dados mestres e donos funcionais.
- SOC/CSIRT, gestão de vulnerabilidades, backup/DR e operação 24x7 quando exigida.
- Comitê multidisciplinar, jurídico, encarregado, segurança, arquivo, acessibilidade e controle interno.

## 13. Sequenciamento recomendado

### Fase 0 — governança e prova de arquitetura
Definir casos de uso, classificação, finalidade, autonomia, base legal, SLO, retenção, evidências e critérios de aceite. Construir threat model e conjunto de avaliação com dados sintéticos.

### Fase 1 — baixo risco
Implantar catálogo, IAM, RAG controlado, consulta/rascunho A0–A1, citações, auditoria, exportação e operação manual. Validar isolamento, acessibilidade, custo e restauração.

### Fase 2 — workflows e integrações
Adicionar filas, espera, retries, webhooks, adaptadores de legado e aprovações A2. Executar testes de contrato, idempotência, reconciliação e falha.

### Fase 3 — ações controladas
Adicionar Tool Gateway, contas técnicas, dupla autorização, A3 limitado, monitoramento de efeitos externos e revisão independente.

### Fase 4 — escala e dedicação
Medir necessidade real de serviços separados, runtime dedicado, chaves próprias, cluster por órgão, modelos locais e DR regional. Só então ampliar para casos de maior impacto, mediante autorização formal.

## 14. Critérios de aceite da arquitetura

A arquitetura só deve avançar para produção quando demonstrar, em ambiente representativo:

- inventário e responsável para 100% dos agentes, versões, ferramentas, dados, finalidade, risco e revisão;
- correlação de todas as chamadas de ferramenta e ações externas com identidade, órgão, versão e aprovação exigida;
- ausência de acesso cruzado entre tenants, classificações e ambientes em testes independentes;
- restauração, failover, rollback de modelo e operação manual dentro do RTO/RPO;
- exportação e importação verificadas de agentes, políticas, documentos/metadados, avaliações, logs e evidências;
- avaliação aprovada de factualidade, recuperação, segurança, viés, robustez, acessibilidade, latência e custo por caso de uso;
- identificação clara da automação, canal de contestação e atendimento humano;
- contrato e documentação de localização, suboperadores, uso para treinamento, retenção, incidentes e encerramento;
- nenhum efeito jurídico ou decisão de alto impacto executado sem autoridade competente e revisão definida.

## 15. Limites da proposta

Esta é uma arquitetura de referência, não uma confirmação de que o SquadOS ou qualquer fornecedor atende aos requisitos. A análise pública do SquadOS não revelou banco, broker, workers, garantias de entrega, topologia de rede, escalabilidade, implementação de memória ou isolamento físico; essas lacunas devem ser tratadas como itens de diligência e aceite, não como premissas.[R2]

A validação jurídica, arquivística, de segurança, acessibilidade, contratação e soberania permanece necessária antes de edital, contratação ou produção.[R1]

## Fontes de entrada

- **[R1]** [Requisitos da plataforma](../product/requisitos-plataforma-agentes-orgaos-publicos.md), levantamento preliminar produzido no trabalho upstream, 13 dez. 2026. Contém requisitos, riscos, governança, critérios de aceite e fontes normativas oficiais.
- **[R2]** [Mapa público de arquitetura](../research/relatorio-squados-arquitetura.md), mapeamento público produzido no trabalho upstream, 13 dez. 2026. Contém fatos observados, inferências controladas, desconhecidos e fontes públicas do SquadOS.

As referências normativas detalhadas permanecem no documento [R1]; esta proposta não transforma a citação normativa em parecer jurídico.
