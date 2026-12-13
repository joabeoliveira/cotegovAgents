# SquadOS — mapa público de arquitetura e fluxos

**Escopo.** Análise somente de páginas públicas: entrada do app, documentação oficial e política de privacidade. Não foi usado login, enumeração de endpoints protegidos, exploração, bypass de autenticação nem obtenção de código proprietário. A entrada pública do app redireciona para `/admin/auth`, exibindo apenas o formulário de acesso.[1]

**Data da observação:** 13 de dezembro de 2026.

## 1. Resumo executivo

O material público descreve uma plataforma multi-organização com dois tipos centrais de agentes:

- **Atendentes:** agentes voltados a clientes e leads em canais externos; recebem prompt, modelo, ferramentas, conhecimento, entradas e regras de segurança.[2]
- **Bots:** colegas de IA internos, usados pelo time em conversas, tarefas, pesquisas, documentos e rotinas.[9]

A arquitetura observável é orientada a **configuração + execução por eventos**: uma caixa de entrada recebe mensagens e roteia para humano ou Atendente; transferências encaminham conversas já existentes; automações iniciam ou retomam contatos sem nova mensagem.[10] Atendentes podem usar ferramentas nativas, HTTP, MCP e conectores; o pipeline carrega vínculos ativos e contratos de ferramentas para o modelo, condicionado ao contexto.[3][4]

Há controles explícitos de acesso por departamentos, permissões por área, compartilhamento por recurso e capacidades granulares em alguns módulos, como webhooks.[7][11] A documentação também descreve histórico de execuções, fila, estados, passos, custos, saídas com retenção de 90 dias para automações e dados de observabilidade como logs, Sentry, breadcrumbs, auditoria e métricas anonimizadas.[6][8]

**Limite importante:** a documentação não permite confirmar a topologia interna completa, filas/worker reais, banco de dados, orquestrador, infraestrutura, consistência transacional ou limites de escalabilidade. Essas partes ficam como desconhecidas ou inferências controladas.

## 2. Diagrama de alto nível observado/inferido

```mermaid
flowchart LR
  U[Cliente / lead] --> C[Caixa de entrada]
  C -->|destino humano| CRM[Conversas / CRM]
  C -->|destino IA| A[Atendente]
  T[Outro Atendente] -->|Transferir Conversa| A
  SCH[Automação / gatilho] --> Q[Execução de fluxo]
  Q --> A
  A --> P[Prompt + modelo + histórico]
  A --> K[FAQ / páginas anexadas / Drive]
  A --> F[Ferramentas]
  F --> N[Ferramentas nativas]
  F --> H[HTTP da organização]
  F --> M[Servidor MCP]
  F --> X[Conectores / contas externas]
  A --> O[Resposta / ação / transferência]
  Q --> R[Atividade, passos, status, custo]
  E[Eventos] --> W[Webhooks externos]
  D[Departamentos e compartilhamentos] -. controla .-> A
  D -. controla .-> K
  D -. controla .-> R
```

**Fato:** os componentes e relações principais acima são explicitamente descritos na documentação.[2][6][7]

**Inferência:** `Q` representa uma camada de execução assíncrona porque a documentação expõe estados “Na fila”, “Executando”, esperas, retomadas e runs pai/filho; ela não revela o produto tecnológico usado para implementar essa camada.[6]

## 3. Módulos e responsabilidades

### 3.1 Identidade, organização e acesso

- A organização agrupa usuários, departamentos, bots, Atendentes, caixas, salas e recursos compartilhados.[7]
- Toda pessoa pertence a pelo menos um departamento; os acessos somam-se quando a pessoa participa de mais de um.[7]
- `Administradores` é um departamento fixo com acesso amplo, inclusive pessoas, departamentos, cobrança e relatórios.[7]
- Permissões públicas documentadas cobrem Bots, Atendentes IA, Atendimento/CRM, Campanhas, Cérebro, Time e Studio; há distinção entre todos, itens selecionados, tudo e compartilhados.[7]
- Recursos individuais têm compartilhamento próprio: Bots podem ser Todos, administradores, privado ou departamentos; páginas da Base de Conhecimento e Drive têm controles próprios.[7]

**Desconhecido:** não é público, nas páginas consultadas, o modelo completo de papéis internos, o mecanismo de sessão, o provedor exato de autorização do app além das referências à autenticação Supabase na política, ou a matriz completa de auditoria por ação.[8]

### 3.2 Atendentes

O editor público expõe seções independentes: Prompt, Ferramentas, Conhecimento, Caixas de Entrada, Modelo, Multimodal, Segurança e Avançado.[2]

O fluxo documentado é:

1. Criar o registro e escolher nome/categoria.
2. O novo Atendente nasce ativo, com prompt vazio e Hub habilitado; canais externos não são conectados automaticamente.[2]
3. Configurar prompt, fontes, ferramentas, modelo, multimodalidade, guardrails e limites.
4. Salvar a seção atual; o teste usa a versão salva, não o rascunho.[2]
5. Testar casos normais, fora de escopo, ferramentas, conhecimento, multimodalidade, recusa, transferência e segurança.[2]
6. Só depois conectar caixas de entrada externas.[2]

A documentação recomenda mínimo privilégio para conhecimento e ferramentas e validação de ações persistentes em ambiente seguro.[2][3]

### 3.3 Bots internos e “Squady”

Bots trabalham dentro da empresa, com o time, em conversas, tarefas, pesquisas, documentos e rotinas; suas conversas privadas ficam no histórico do usuário.[9] A área pública menciona atalhos para aprovações, rotinas, skills e conectores, além de catálogo e busca de bots.[9]

O **Squady** é apresentado como um Bot coordenador: ajuda a encontrar bots, montar um time ou ajustar Bots/Atendentes, inclusive a partir da bolha contextual da interface.[9]

**Desconhecido:** a documentação pública consultada não detalha suficientemente o esquema de tarefas internas, filas de trabalho do time, scheduling de Bots, mecanismo de delegação entre Bots, SLAs ou política de retries desses trabalhos. Não se deve tratar “tarefas” como um módulo tecnicamente mapeado apenas porque aparece na descrição comercial.

### 3.4 Entradas, canais e roteamento

Uma caixa de entrada é o ponto de entrada de um canal ou endereço de atendimento. O catálogo documentado inclui WhatsApp, Instagram, e-mail, Telegram, página pública, widget e API.[10]

Cada caixa possui um destino padrão: atendimento humano, uma pessoa ou um Atendente de IA. Um Atendente pode receber várias caixas; cada caixa tem um único destino padrão. Horários podem alternar entre equipe e IA.[10]

Há três caminhos de entrada/encaminhamento:

- mensagem nova por caixa;
- transferência de conversa existente entre Atendentes;
- automação iniciando ou retomando contato sem mensagem nova.[10]

### 3.5 Ferramentas e integrações

Os grupos de ferramentas observáveis são:

- **Nativas:** implementadas pelo SquadOS, com contrato de entrada/saída.
- **HTTP da organização:** endpoints REST reutilizáveis.
- **MCP:** servidores cadastrados, com seleção explícita das ferramentas descobertas.
- **Conectores/Composio:** contas externas e ações permitidas.[3][4]

O modelo recebe nome, descrição, parâmetros, prompt e histórico; isso não garante que a ferramenta será chamada. A documentação recomenda reduzir ferramentas, descrever quando usar/não usar, pedir confirmação em ações sensíveis e testar efeitos reais.[3]

O catálogo nativo observado inclui memória estruturada/anotações, AutoPrompt, data/hora, e-mail ao cliente, geração de imagem, pesquisa na web, tags de conversa/contato e transferência de conversa.[4]

**Controle relevante:** servidores MCP, HTTP da organização e conectores são administrativamente vinculados; usuários comuns podem ter acesso às ferramentas nativas conforme o departamento, mas não necessariamente criar recursos organizacionais.[3][4]

### 3.6 Conhecimento, memória e armazenamento lógico

A Base de Conhecimento organiza páginas e pastas com políticas, produtos e processos. O acesso é controlado por página/pasta, com leitura/edição, herança de pasta, histórico, restauração e lixeira de 30 dias.[5]

Atendentes recebem páginas anexadas inteiras e somente para leitura; também podem usar FAQ de Atendimento e arquivos específicos do Drive.[5] A busca da Base de Conhecimento é textual, com maior peso para termos do título.[5]

A documentação descreve importação de MD, HTML, TXT, ZIP, PDF e DOCX, exportação em ZIP Markdown, links entre páginas, grafo e histórico de versões.[5]

A política de privacidade declara que o serviço processa configurações de agentes, histórico de conversas, itens da base, arquivos enviados e saídas de IA; menciona Supabase Auth, Stripe, OpenRouter, Composio, Sentry e logs/auditoria como partes do tratamento de dados.[8]

**Inferência:** existe uma separação lógica entre conteúdo interno do Cérebro, conhecimento anexado a Atendentes e FAQ de atendimento. O material público não permite concluir se isso corresponde a bancos, índices ou serviços fisicamente separados.

### 3.7 Automações, fila e execução

Automações são grafos acionados por eventos, agenda, ausência de resposta, comandos, tags, audiência ou retomada. O editor permite testar o canvas atual ou uma versão publicada imutável.[6]

A atividade exibe runs com data, contato, gatilho, status e custo; há filtros para em andamento/na fila, terminados, saídos antes do fim e falhos. A lista é atualizada periodicamente enquanto há execução.[6]

Estados documentados: **Na fila**, **Executando**, **Concluída**, **Falhou** e **Cancelada**. Esperas e continuação após orçamento aparecem como “Na fila”. Gatilhos de audiência, ausência de resposta e agenda podem produzir um run pai e filhos para cada contato, conversa ou horário.[6]

Testes não são totalmente isolados: webhook é chamado de verdade, análise com IA consome créditos e consultas podem usar registros reais; mensagens/e-mails são simulados. O histórico de saída de cada passo é retido por 90 dias após o término.[6]

**Inferência:** há um executor de grafo com persistência de runs/passos e algum mecanismo de fila/retomada. A tecnologia da fila, o particionamento, a garantia de entrega e o comportamento sob concorrência não são públicos.

### 3.8 Observabilidade e eventos

Para automações, a linha do tempo mostra nó, horário, tentativa, status, entrada de configuração, saída e erro; o grafo marca nós percorridos.[6] O custo soma créditos consumidos pelos passos de IA.[6]

Webhooks de eventos enviam POST para sistemas externos para eventos persistentes como mensagens, conversas, satisfação, contatos e tags. A documentação descreve URL HTTPS, assinatura/chave de verificação, testes, filtros, histórico, retentativas e estados ativo/desativado/desativado por falha.[11]

A política de privacidade cita Sentry error stack traces, breadcrumbs, metadados de requisição, entradas de audit log e métricas de performance anonimizadas como dados de observabilidade.[8]

**Desconhecido:** não há visão pública suficiente sobre dashboards operacionais, tracing distribuído, métricas de fila, alertas, correlação entre request/run e exportação de logs.

## 4. Exemplos de fluxos públicos

### Fluxo A — criação segura de um Atendente

```text
Criar Atendente
  -> prompt vazio + ativo + Hub habilitado
  -> configurar Prompt, Conhecimento, Ferramentas, Modelo e Segurança
  -> salvar seção
  -> Testar Atendente usando versão salva
  -> testar escopo, recusa, ferramentas e transferência
  -> conectar WhatsApp/Instagram/Telegram/widget/API
  -> receber conversa na caixa e rotear ao Atendente
```

O ponto de segurança é separar criação/configuração/teste de publicação de canal.[2]

### Fluxo B — mensagem externa com ferramenta

```text
Mensagem externa
  -> Caixa de entrada
  -> destino padrão = Atendente
  -> carregar prompt + histórico + vínculos ativos
  -> modelo escolhe (ou não) ferramenta
  -> Nativa / HTTP / MCP / Conector
  -> resposta, ação, confirmação ou transferência
  -> conversa e eventos observáveis
```

A chamada depende de contrato, configuração, contexto e permissões; o ponto verde da UI significa configuração conhecida, não sucesso real da chamada.[3][4]

### Fluxo C — automação agendada

```text
Gatilho Agendar
  -> run pai
  -> runs filhos por contato/horário
  -> Na fila -> Executando
  -> passos e condições
  -> Aguardar / retomada
  -> Concluída, Falhou ou Cancelada
  -> Atividade + custo + timeline + retenção de saída
```

Esse modelo é documentado para automações, não deve ser generalizado sem evidência para as tarefas internas dos Bots.[6]

### Fluxo D — evento para sistema externo

```text
Evento persistente
  -> filtro do webhook
  -> envelope assinado
  -> POST HTTPS
  -> histórico/status
  -> retentativas em falha
  -> eventual desativação por falha
```

A documentação pública descreve limite de 10 webhooks por organização e capacidades `webhooks.view`, `webhooks.write` e `webhooks.delete`.[11]

## 5. Capacidades relevantes para uma futura plataforma de agentes

1. **Separar agentes externos e internos**: contratos, canais, dados e riscos são diferentes.
2. **Editor modular e versionado**: prompt, modelo, conhecimento, ferramentas, multimodalidade e segurança com salvamento explícito.
3. **Ambiente de teste com distinção clara entre simulado e real**; sinalizar chamadas externas e consumo de créditos.
4. **Publicação controlada**: agente pode existir inativo, ser testado e só então ser conectado a um canal.
5. **Roteamento por caixa de entrada** com destino humano, pessoa ou agente e agendas de atendimento.
6. **Catálogo de ferramentas com mínimo privilégio**, contratos tipados, contexto de validade e confirmação de ações sensíveis.
7. **Suporte a HTTP, MCP e conectores** com configuração compartilhada e seleção de ações por agente.
8. **Camadas de conhecimento**: páginas internas, FAQ externo, arquivos anexados, herança de acesso e histórico de versões.
9. **Orquestração de workflows** com gatilhos, grafos, condições, espera, retomada, runs pai/filho e estados explícitos.
10. **Persistência de execução**: timeline por passo, entrada/saída/erro, tentativas, custo e retenção configurável.
11. **Eventos externos confiáveis**: webhooks assinados, filtros, retentativas, idempotência e histórico.
12. **RBAC/ABAC por departamento e recurso**, com capacidades granulares e compartilhamento independente.
13. **Observabilidade de produto e plataforma**: auditoria, Sentry, breadcrumbs, métricas, tracing, filas e correlação de execução.
14. **Guardrails e governança**: proteção contra jailbreak/injeção, escopo de ferramenta, limites de etapa, custo e transferência humana.
15. **Privacidade por desenho**: separar conteúdo de organização, tokens OAuth, identificadores de canais e dados de observabilidade; declarar retenção e suboperadores.
16. **Documentação de limites e comportamento real**: diferenciar o que a interface promete, o que a simulação faz e o que uma execução real comprova.

## 6. Fatos, inferências e desconhecidos

### Fatos observados

- A entrada pública do app mostra autenticação e não oferece superfície funcional sem conta.[1]
- Docs oficiais distinguem Bots internos de Atendentes externos.[2][9]
- Atendentes têm editor por seções, teste da versão salva e conexão posterior de canais.[2]
- Existem caixas de entrada, automações, ferramentas nativas/HTTP/MCP/conectores, Base de Conhecimento, departamentos e webhooks.[3][5][7]
- A política pública cita categorias de dados, Supabase Auth, Stripe, OpenRouter, Composio, Sentry, logs e auditoria.[8]

### Inferências razoáveis

- O produto precisa de uma camada persistente de execução assíncrona para automações, dadas fila, espera, retomada e runs pai/filho.[6]
- O processamento de ferramentas é provavelmente montado por turno a partir de vínculos ativos e contexto, conforme a descrição do pipeline.[3][4]
- O sistema tem separação lógica entre conhecimento interno e conhecimento entregue a Atendentes.[5]

### Pontos desconhecidos

- Banco(s), esquema físico, vetorização/RAG, broker de filas, workers, orquestrador, cloud, regiões e topologia de rede.
- Garantias de entrega/exatamente-uma-vez, idempotência e ordenação de mensagens, eventos e automações.
- Limites de concorrência, throughput, quotas internas, autoscaling e isolamento entre organizações.
- Implementação de memória, tarefas internas de Bots, delegação multiagente e priorização de filas.
- Matriz completa de auditoria, retenção de todos os tipos de dados e controles administrativos não expostos na documentação pública.

## 7. Conclusão

O SquadOS público se apresenta como uma plataforma de agentes com dois planos de uso: atendimento externo orientado por canais e colegas internos orientados por colaboração. Seu desenho funcional combina agentes configuráveis, ferramentas com escopo, conhecimento controlado, caixas de entrada, automações event-driven, histórico de execuções, webhooks e permissões por departamentos. Para projetar uma plataforma futura, os elementos mais importantes a reproduzir são a separação entre configuração e publicação, o mínimo privilégio, a observabilidade por execução, a distinção entre simulação e efeito real e a governança explícita de conhecimento, ferramentas e canais.

O mapa acima não deve ser interpretado como descrição da infraestrutura interna: essa camada permanece não observável a partir dos materiais públicos consultados.

## Sources

[1] https://app.squados.io/admin/auth — SquadOS app public entry
[2] https://www.squados.io/pt/docs/agents/criando-agentes — Criando Atendentes
[3] https://www.squados.io/pt/docs/atendentes/ferramentas — Ferramentas do Atendente
[4] https://www.squados.io/pt/docs/atendentes/ferramentas-nativas/visao-geral — Ferramentas Nativas
[5] https://www.squados.io/pt/docs/base-de-conhecimento/visao-geral — Base de Conhecimento
[6] https://www.squados.io/pt/docs/automations/execucoes-e-testes — Execuções e testes
[7] https://www.squados.io/pt/docs/hub/departamentos — Departamentos e acessos
[8] https://www.squados.io/en/privacy — Privacy Policy
[9] https://www.squados.io/pt/docs/bots/visao-geral — Bots - visão geral
[10] https://www.squados.io/pt/docs/triggers/visao-geral — Visão Geral dos Gatilhos
[11] https://www.squados.io/pt/docs/api/webhooks-de-eventos — Webhooks de eventos
