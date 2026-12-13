# Análise do SquadOS para uma plataforma de agentes no setor público brasileiro

**Data:** 13 de dezembro de 2026  
**Escopo:** engenharia reversa funcional baseada exclusivamente em superfícies públicas do SquadOS e adaptação arquitetural para órgãos públicos brasileiros.  
**Natureza:** documento de referência técnica e de governança; não é laudo de conformidade, parecer jurídico, pentest ou comprovação de que o SquadOS atende aos requisitos públicos.

## 1. Conclusão executiva

O SquadOS público apresenta um padrão funcional de plataforma de agentes composto por dois planos principais:

- **Atendentes:** agentes voltados a clientes e leads, conectados a caixas de entrada e canais externos.
- **Bots internos:** agentes usados por equipes para conversas, tarefas, pesquisas, documentos e rotinas.

A arquitetura funcional observável combina:

1. agentes configuráveis por prompt, modelo, conhecimento, ferramentas e segurança;
2. publicação separada de configuração e conexão a canais;
3. roteamento por caixas de entrada para humano, pessoa ou agente;
4. ferramentas nativas, HTTP, MCP e conectores;
5. base de conhecimento com permissões e histórico;
6. automações disparadas por eventos, agenda e condições;
7. execução persistente com fila, estados, espera, retomada, runs pai/filho, custo e timeline;
8. webhooks assinados com histórico e retentativas;
9. controles por organização, departamentos e compartilhamento de recursos.

Esses elementos são bons **padrões funcionais de referência**, mas não devem ser copiados como prova de segurança ou conformidade. A documentação pública não revela banco de dados, broker, workers, topologia de rede, garantias de entrega, isolamento físico, escalabilidade, implementação de memória, tarefas internas de Bots ou todos os controles administrativos.

A recomendação é construir uma arquitetura original inspirada nessas capacidades, porém orientada por governança pública: finalidade e base legal, classificação da informação, RBAC + ABAC, segregação por órgão, auditoria probatória, retenção arquivística, aprovação humana, reversibilidade, acessibilidade, portabilidade e operação manual segura.

## 2. Limites e método da análise

A análise do SquadOS foi realizada somente sobre:

- entrada pública do aplicativo, que direciona para autenticação;
- documentação oficial pública;
- política pública de privacidade.

Não foram usados login, bypass, exploração, enumeração de superfícies protegidas, engenharia social, obtenção de código proprietário ou acesso a infraestrutura interna. Portanto, os resultados devem ser classificados como:

- **Fato observado:** explicitamente descrito ou visualizado em fonte pública;
- **Inferência controlada:** consequência arquitetural razoável dos fatos, sem confirmação da implementação;
- **Desconhecido:** informação que exige demonstração do fornecedor, teste ou auditoria.

## 3. Mapa funcional observado

```mermaid
flowchart LR
  U[Cliente / servidor / sistema legado] --> G[Gateway de canais e APIs]
  G --> C[Caixa de entrada / caso]
  C -->|humano| H[Servidor responsável]
  C -->|IA| A[Atendente]
  B[Bots internos] --> T[Tarefas e colaboração]
  S[Evento / agenda / comando] --> Q[Executor de automações]
  Q --> A
  A --> P[Prompt + modelo + histórico permitido]
  A --> K[Conhecimento / FAQ / arquivos]
  A --> F[Ferramentas]
  F --> N[Nativas]
  F --> X[HTTP institucional]
  F --> M[MCP]
  F --> E[Conectores externos]
  A --> O[Resposta / ação / transferência]
  Q --> R[Run, passos, status, custo e erros]
  W[Webhook assinado] --> I[Sistemas externos]
  D[Organização, departamentos e permissões] -.-> A
  D -.-> K
  D -.-> R
```

### 3.1 Atendentes

O editor público é modular e separa Prompt, Ferramentas, Conhecimento, Caixas de Entrada, Modelo, Multimodalidade, Segurança e Avançado. O fluxo documentado cria o agente, permite configuração e teste da versão salva, e somente depois conecta canais externos.

**Insight reutilizável:** separar claramente criação, configuração, homologação e publicação reduz o risco de expor um agente ainda não avaliado.

### 3.2 Bots internos

Bots são descritos como colegas de IA para uso interno, com conversas, tarefas, pesquisas e documentos. O material público também apresenta um Bot coordenador, o Squady.

**Limite:** não há evidência pública suficiente sobre filas, scheduling, retries, delegação multiagente, SLAs ou execução interna de tarefas. Esses componentes não devem ser tratados como tecnicamente comprovados.

### 3.3 Canais e roteamento

As caixas de entrada funcionam como pontos de entrada de canais e podem direcionar para atendimento humano, uma pessoa ou um Atendente. O modelo documentado admite mensagem nova, transferência de conversa existente e automações que iniciam ou retomam contato.

Para o setor público, esse conceito deve ser ampliado com identificação clara de automação, canal alternativo, acessibilidade, transferência para servidor responsável e bloqueio de efeitos formais sem autorização.

### 3.4 Ferramentas

A documentação pública descreve quatro classes:

- ferramentas nativas;
- endpoints HTTP da organização;
- servidores MCP;
- conectores e contas externas.

Para órgãos públicos, cada ferramenta deve ter contrato tipado, classificação máxima, finalidade, conta técnica, quota, allowlist, timeout, idempotência, aprovação exigida e registro de efeito externo. Ferramentas destrutivas, financeiras, disciplinares ou irreversíveis devem exigir confirmação humana forte.

### 3.5 Conhecimento e memória

A Base de Conhecimento possui páginas, pastas, permissões, herança, histórico, restauração e importação/exportação. Atendentes podem receber páginas e arquivos autorizados em modo de leitura.

Na arquitetura pública, embeddings e memória devem herdar classificação e ACL do conteúdo original. Memória persistente não deve ser implícita: precisa de finalidade, proprietário, prazo, política de exclusão e auditoria.

### 3.6 Automações e execução

O SquadOS documenta automações com gatilhos, grafos, condições, espera, retomada, runs pai/filho, estados de fila, execução, conclusão, falha e cancelamento. A atividade exibe passos, entradas, saídas, erros, tentativas e custos.

**Inferência:** há uma camada persistente de execução assíncrona.  
**Desconhecido:** tecnologia de fila, consistência, ordenação, garantia de entrega, concorrência e comportamento em falhas.

### 3.7 Observabilidade e webhooks

Há documentação pública sobre timeline de execução, custo, logs de erro, auditoria, webhooks HTTPS, assinatura/chave de verificação, filtros, histórico e retentativas.

Para uso público, isso deve ser separado em:

- observabilidade técnica, com minimização de dados;
- ledger de auditoria append-only ou WORM, com retenção definida;
- evidências de execução e decisão humana;
- dashboards segregados por função e classificação.

## 4. O que reaproveitar, modificar e criar

| Capacidade | Tratamento proposto | Adaptação necessária |
|---|---|---|
| Separação entre Atendentes e Bots | Reaproveitar e ampliar | Diferenciar riscos, dados, canais e autonomia |
| Editor modular | Reaproveitar | Versionamento imutável, aprovação e checksum |
| Teste antes da publicação | Tornar obrigatório | Dados sintéticos por padrão e indicação de efeitos reais |
| Caixas de entrada | Reaproveitar | Acessibilidade, canal alternativo e transferência humana |
| Ferramentas HTTP/MCP/conectores | Reaproveitar conceitualmente | Tool Gateway, allowlist, classificação, quota e aprovação |
| Base de Conhecimento | Reaproveitar | ACL, vigência, finalidade, classificação e citações |
| Automações event-driven | Reaproveitar | Estado durável, idempotência, retries, DLQ e cancelamento |
| Timeline e custo | Expandir | Política aplicada, fontes, identidade, decisão e retenção |
| Webhooks | Reaproveitar | Gateway institucional, assinatura, replay, idempotência e DLP |
| Departamentos | Modificar | RBAC + ABAC por órgão, unidade, finalidade e classificação |
| Memória | Modificar radicalmente | Memória explícita, classificada, limitada e eliminável |
| Coordenação multiagente | Criar com limites | Grafo aprovado, orçamento, identidade própria e sem escalada |
| Finalidade e base legal | Criar | Inventário de tratamento e avaliação de impacto |
| Classificação da informação | Criar | Política de fluxo antes do modelo e da ferramenta |
| Aprovação e contestação | Criar | Fila humana, dupla autorização e atendimento alternativo |
| Cofre de evidências | Criar | Auditoria, retenção arquivística, exportação e saída |
| Gateway de modelos | Criar | Localização, quotas, fallback, custo e troca de provedor |

## 5. Arquitetura-alvo recomendada

```text
[Canais / API Gateway]
          |
[IAM institucional + MFA + PDP/PEP]
          |
[Catálogo e governança de agentes]
          |
[Orquestrador de casos e workflows]
       /          |             \
[Atendimento] [Bots internos] [Automação]
       \          |             /
        [Runtime de agentes governado]
          /       |       |       \
      [RAG] [Guardrails] [Tool Gateway] [Model Gateway]
        |                    |             |
 [Documentos]        [Legados/API]   [Provedores aprovados]
          \       [Aprovação humana]      /
           [Auditoria + evidências + observabilidade]
                         |
                 [Eventos institucionais]
```

### Serviços essenciais

- **Gateway:** TLS, rate limit, correlação, idempotência e roteamento.
- **IAM:** federação institucional, MFA, ciclo de vida e acesso privilegiado temporário.
- **PDP/PEP:** decisão e aplicação de política por identidade, órgão, finalidade, classificação, risco e ação.
- **Catálogo:** agentes, versões, modelos, ferramentas, bases, responsáveis, avaliações e aprovações.
- **Orquestrador:** casos, filas, espera, retries, cancelamento, SLA e escalonamento.
- **Runtime:** contexto permitido, modelo, tool calls, limites e evidências.
- **RAG:** ingestão versionada, ACL, vigência, classificação e citações.
- **Tool Gateway:** schemas, allowlist, sandbox, contas técnicas, confirmação e circuit breaker.
- **Aprovação humana:** revisão, edição, rejeição, justificativa, dupla autorização e contestação.
- **Audit Ledger:** eventos append-only, hash/encadeamento, retenção e exportação.
- **Observabilidade:** métricas, logs minimizados, traces, alertas e custos.

### Modelo de autonomia

- **A0 — consulta:** sem escrita ou comunicação externa.
- **A1 — rascunho:** prepara classificação, resumo ou documento; publicação exige humano.
- **A2 — operação reversível:** executa alteração limitada com confirmação e rollback.
- **A3 — execução controlada:** ações previamente autorizadas, com conta técnica e amostragem.
- **A4 — ato de alto impacto:** não automatizar como decisão final; o agente apenas subsidia a autoridade competente.

## 6. Requisitos públicos indispensáveis

### Governança e responsabilidade

Cada agente precisa registrar finalidade, responsável, órgão, dados tratados, base legal a validar, risco, modelo, ferramentas, fontes, versão, aprovação e data de revisão. O órgão deve ter comitê multidisciplinar com TI, segurança, encarregado, jurídico, arquivo, acessibilidade, negócio e controle interno quando aplicável.

### Privacidade e classificação

A plataforma deve impedir fluxo incompatível com classificação, finalidade ou jurisdição. Deve suportar minimização, retenção configurável, direitos dos titulares quando aplicáveis, incidentes, suboperadores, localização, exportação e eliminação verificável.

### Isolamento

O padrão deve ser tenant lógico forte com namespaces, filtros e chaves por órgão. Dados de maior criticidade devem permitir banco, índice vetorial, filas, backups, observabilidade e chaves dedicados. Testes de isolamento devem cobrir contexto, memória, embeddings, caches, logs, backups e exports.

### Auditoria

Cada execução deve ser correlacionável a identidade, órgão, agente, versão, modelo, fontes, política, ferramentas, aprovação, efeito externo, custo e tempo. Segredos e dados pessoais devem ser minimizados ou referenciados por digest quando a cópia integral não for necessária.

### Interoperabilidade e saída

A arquitetura deve usar APIs documentadas, eventos versionados, schemas abertos, idempotência, outbox, retries, DLQ, webhooks assinados e exportação de configurações, dados, avaliações, logs e evidências. O órgão deve conseguir trocar modelo/provedor e encerrar o contrato sem perda de continuidade.

## 7. MVP recomendado

### Caso de uso

Triagem assistida e rascunho de resposta interna, com uma unidade piloto, um corpus controlado e autonomia A0–A1.

O agente pode:

- consultar fontes autorizadas;
- sugerir classificação e unidade/fila;
- apontar campos faltantes;
- resumir documentos;
- elaborar rascunho editável;
- indicar fontes, versões, lacunas e incertezas;
- encaminhar para revisão humana.

O agente não deve:

- decidir concessão, sanção, benefício, contratação ou fiscalização;
- publicar, protocolar, assinar ou enviar comunicação externa;
- alterar cadastro, permissões, pagamentos ou registros funcionais;
- inferir perfil sensível, fraude ou risco individual;
- executar código, SQL arbitrário, RPA ou chamada não aprovada;
- consultar internet aberta como fundamento institucional;
- memorizar dados fora da política definida.

### Fases

| Fase | Resultado | Gate |
|---|---|---|
| 0 — Descoberta | caso, finalidade, dados, risco, responsáveis, linha de base | escopo A0–A1 aprovado |
| 1 — PoC offline | qualidade em dados sintéticos/desidentificados | limiares e erros conhecidos |
| 2 — MVP assistido | IAM, RAG, revisão, auditoria, exportação | isolamento e rastreabilidade |
| 3 — Piloto | volume limitado e dados autorizados | benefício sem aumento material de risco |
| 4 — Integração de leitura | legado sem escrita automática | reconciliação e degradação manual |
| 5 — Ações reversíveis | Tool Gateway, confirmação e rollback | efeitos controlados e auditáveis |
| 6 — Escala | dedicação, modelos alternativos, DR | decisão formal de ampliar, limitar ou encerrar |

## 8. Critérios de aceite

O MVP só deve avançar para piloto quando:

1. houver responsável nominal pelo processo, agente, corpus, política e operação;
2. toda execução apontar para versões imutáveis de agente, modelo, prompt e fontes;
3. não existir caminho de publicação ou escrita automática;
4. toda sugestão puder ser editada, rejeitada ou transferida;
5. fontes, vigência, ausência e incerteza forem exibidas;
6. testes e produção estiverem separados e classificados;
7. testes independentes não demonstrarem vazamento entre órgãos/unidades;
8. prompt injection e tool calls não autorizadas forem negados e auditados;
9. a execução puder ser reconstruída por `correlation_id`;
10. exportação, rollback, interrupção e operação manual forem exercitados;
11. acessibilidade e segurança não tiverem bloqueios críticos;
12. houver treinamento, suporte, canal de incidente e comunicação ao usuário;
13. existir plano de encerramento e preservação das evidências necessárias.

## 9. Riscos prioritários

| Risco | Controle mínimo |
|---|---|
| Alucinação ou fonte vencida | RAG versionado, citações, vigência e revisão humana |
| Prompt injection e exfiltração | conteúdo não confiável, DLP, allowlist, sandbox e testes adversariais |
| Vazamento entre órgãos | tenant/chaves/índices segregados e testes independentes |
| Ato administrativo indevido | níveis A0–A4, aprovação humana e dupla autorização |
| Uso secundário pelo fornecedor | cláusula contratual, bloqueio de treinamento e auditoria |
| Lock-in de modelo/SaaS | Model Gateway, formatos abertos, exportação e plano de saída |
| Custo imprevisível | quotas, budgets por execução, alertas e medição por caso |
| Perda de evidências | ledger, retenção, backup imutável e restauração testada |
| Acessibilidade insuficiente | WCAG/eMAG aplicável, testes com usuários e canal alternativo |
| Falta de operação | runbooks, suporte, SLO realista e gate de capacidade |

## 10. Lacunas que exigem diligência do fornecedor

Antes de contratar ou declarar conformidade, exigir evidência reproduzível sobre:

- arquitetura e fluxo de dados atuais;
- localização de dados, backups, logs e suporte;
- subcontratados e uso de dados para treinamento;
- isolamento físico e lógico entre organizações;
- retenção e eliminação por categoria de dado;
- banco, filas, workers, escalabilidade e limites de concorrência;
- garantias de entrega, ordenação, idempotência e retries;
- matriz completa de auditoria e acesso privilegiado;
- testes de segurança, acessibilidade, desempenho e recuperação;
- exportação, restauração e encerramento contratual;
- demonstração em homologação com dados sintéticos e cenários de falha.

## 11. Decisão recomendada

**Não se recomenda adotar ou replicar o SquadOS diretamente como solução pública sem diligência.** Recomenda-se usar o seu modelo funcional como referência para um produto próprio ou adaptado, começando por um MVP A0–A1 de triagem e rascunho, com aprovação humana, fontes institucionais versionadas, auditoria, isolamento por órgão, exportação e modo manual.

O avanço para integrações, ações reversíveis ou maior autonomia deve depender de gates explícitos de segurança, privacidade, qualidade, acessibilidade, continuidade, operação e aprovação institucional. Qualquer alegação de que o SquadOS atende a um requisito deve ser marcada como `atendido`, `parcial`, `não atendido` ou `não evidenciado` somente após apresentação da evidência correspondente.

## 12. Documentos de suporte produzidos

- `relatorio-squados-arquitetura.md` — mapa público, fluxos, fatos, inferências e desconhecidos.
- [Requisitos da plataforma](../product/requisitos-plataforma-agentes-orgaos-publicos.md) — requisitos funcionais/não funcionais e matriz de evidências.
- [Arquitetura-alvo](../architecture/arquitetura-alvo-plataforma-agentes-setor-publico.md) — arquitetura de referência e decisões técnicas.
- [Roadmap do MVP](../roadmap/roadmap-mvp-validacao-orgaos-publicos.md) — fases, PoC, MVP, gates, métricas e entrevistas.

## 13. Fontes públicas principais do SquadOS

- https://app.squados.io/admin/auth
- https://www.squados.io/pt/docs/agents/criando-agentes
- https://www.squados.io/pt/docs/atendentes/ferramentas
- https://www.squados.io/pt/docs/atendentes/ferramentas-nativas/visao-geral
- https://www.squados.io/pt/docs/base-de-conhecimento/visao-geral
- https://www.squados.io/pt/docs/automations/execucoes-e-testes
- https://www.squados.io/pt/docs/hub/departamentos
- https://www.squados.io/pt/docs/bots/visao-geral
- https://www.squados.io/pt/docs/triggers/visao-geral
- https://www.squados.io/pt/docs/api/webhooks-de-eventos
- https://www.squados.io/en/privacy

## 14. Fontes normativas registradas no levantamento

- Lei nº 13.709/2018 — LGPD.
- Lei nº 12.527/2011 — LAI.
- Lei nº 14.129/2021 — Governo Digital.
- Lei nº 13.146/2015 — Lei Brasileira de Inclusão.
- Resolução CD/ANPD nº 15/2024 — comunicação de incidentes.
- Orientações do Arquivo Nacional sobre gestão documental.
- Modelo de Acessibilidade em Governo Eletrônico — eMAG.

A validação jurídica, arquivística, de segurança, acessibilidade, contratação e soberania continua necessária antes de edital, contratação ou produção.
