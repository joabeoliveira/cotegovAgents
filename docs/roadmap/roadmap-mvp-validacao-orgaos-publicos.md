# Roadmap incremental de MVP e validação com órgãos públicos

**Versão:** 1.0 — 13 de dezembro de 2026  
**Base:** arquitetura-alvo de referência para plataforma de agentes em órgãos públicos.  
**Natureza:** plano de validação e evolução; não substitui análise jurídica, arquivística, de segurança, acessibilidade, contratação ou impacto regulatório.

## 1. Objetivo e tese de validação

Validar, com um ou dois órgãos parceiros, que uma plataforma governada de agentes consegue **reduzir trabalho operacional repetitivo sem transferir a decisão administrativa ao modelo**, preservando revisão humana, rastreabilidade, segregação de dados, acessibilidade e reversibilidade.

A hipótese inicial é:

> Em um fluxo de triagem documental e elaboração de rascunhos de baixa consequência, um agente A0–A1, alimentado por fontes institucionais versionadas, pode acelerar a preparação do trabalho do servidor sem aumentar materialmente erros, vazamentos, retrabalho ou dificuldade de auditoria.

O primeiro caso de uso deve ser escolhido pelo órgão a partir de dados reais ou sintéticos representativos, com finalidade e responsável definidos antes da construção.

## 2. Caso de uso prioritário para o MVP

### Triagem assistida e rascunho de resposta interna

**Exemplo:** receber uma solicitação ou documento em canal interno, classificar o assunto segundo uma taxonomia aprovada, indicar unidade/fila provável, recuperar normas e procedimentos autorizados, sugerir campos faltantes e gerar um rascunho de encaminhamento ou resposta para revisão do servidor.

**Autonomia:**

- **A0:** consulta, busca e apresentação de fontes.
- **A1:** classificação sugerida, resumo, lista de pendências e rascunho editável.
- Toda comunicação externa, publicação, alteração de cadastro ou encaminhamento com efeito formal exige aprovação explícita.

**Por que começar aqui:** o resultado é reversível, a autoridade permanece com o servidor, o benefício é mensurável e o escopo pode ser limitado a uma unidade, uma taxonomia e um conjunto documental controlado.

### Fora do escopo do MVP — não automatizar

O MVP **não deve**:

1. decidir concessão, negativa, sanção, benefício, contratação, fiscalização, prioridade de atendimento ou qualquer ato que afete direitos;
2. publicar ou enviar resposta ao cidadão, órgão externo ou fornecedor sem revisão e confirmação do responsável;
3. assinar, protocolar, movimentar processo ou alterar sistema oficial;
4. criar, excluir ou alterar dados mestres, permissões, lotação, pagamentos ou registros funcionais;
5. selecionar pessoas para fiscalização, investigação, punição ou acesso a políticas públicas;
6. inferir perfil sensível, risco individual, fraude ou intenção do cidadão;
7. produzir parecer jurídico, médico, técnico ou decisório apresentado como manifestação oficial;
8. consultar a internet aberta ou fontes não homologadas como fundamento institucional;
9. executar código, comandos administrativos, SQL arbitrário, RPA ou chamadas externas não aprovadas;
10. memorizar conteúdo pessoal fora do caso e da política de retenção definida;
11. contornar fila, segregação de funções, aprovação, classificação da informação ou controles de acesso;
12. usar dados reais para treinamento do modelo sem base, autorização e governança próprias.

O agente deve declarar que é assistivo, apresentar fontes e incertezas e oferecer transferência para atendimento humano.

## 3. Princípios de execução

- **Humano responsável:** o servidor aprova, edita, rejeita ou encaminha; a aprovação é registrada.
- **Política antes do modelo:** órgão, finalidade, classificação, retenção, risco e permissões são verificados antes da chamada.
- **Fonte antes de opinião:** respostas devem citar documentos e versões; ausência de fonte deve resultar em “não localizado” ou revisão.
- **Falha segura:** indisponibilidade, baixa confiança, conflito de fontes ou tentativa de prompt injection levam a fila manual.
- **Escopo mínimo:** um órgão, uma unidade, um processo e um conjunto de fontes no primeiro piloto.
- **Medição comparável:** estabelecer linha de base manual antes de alegar ganho.
- **Portabilidade:** configurações, avaliações, evidências e dados de teste devem ser exportáveis.

## 4. Roadmap por fases

Estimativas são relativas para uma equipe pequena e multidisciplinar; incluem desenvolvimento, configuração, testes e documentação, mas não presumem disponibilidade imediata dos sistemas do órgão.

| Fase | Objetivo e escopo | Entregáveis principais | Dependências | Esforço relativo | Gate de saída |
|---|---|---|---|---|---|
| **0 — Descoberta e governança** | Escolher caso de uso, delimitar finalidade, risco, dados, responsáveis e linha de base | Termo de experimento; mapa do processo; matriz de riscos; classificação; base legal/finalidade a validar; critérios de sucesso; threat model; plano de entrevistas | Patrocinador; dono do processo; jurídico/encarregado; segurança; arquivo; acessibilidade | **S (1–2 semanas)** | Caso aprovado, escopo A0–A1, dados e responsáveis identificados, sem lacunas críticas abertas |
| **1 — PoC offline** | Testar qualidade em dados sintéticos ou desidentificados, sem integração de escrita | Dataset e gabarito; prompts/versionamento; avaliação de recuperação, citações, classificação e rascunho; relatório de erros | Corpus autorizado; taxonomia; avaliadores servidores; modelo/provedor aprovado para teste | **S–M (2–4 semanas)** | Limiares mínimos de qualidade e segurança atingidos; erros conhecidos catalogados |
| **2 — MVP assistido** | Operar em sandbox com login institucional, RAG filtrado, fila de revisão e rascunho editável | Catálogo; IAM/MFA; caso e run; gateway de modelo; base versionada; Policy mínima; auditoria; revisão humana; exportação; dashboards | Fase 0–1; IdP; armazenamento; cofre; política de retenção; canal de suporte | **M (4–8 semanas)** | Aceite funcional, isolamento e auditoria demonstrados; nenhum efeito externo automático |
| **3 — Piloto controlado** | Usar volume limitado em uma unidade, com dados reais autorizados e operação acompanhada | Plano de rollout; treinamento; runbooks; monitoramento; amostragem de qualidade; incidentes e rollback testados; relatório comparativo | DPO/encarregado e segurança; acordo operacional; janela de suporte; dados autorizados | **M (4–8 semanas)** | Métricas de sucesso sustentadas por período acordado; incidentes dentro do limite; servidores confirmam utilidade |
| **4 — Workflow e integração de leitura** | Integrar fila ou sistema legado preferencialmente em leitura, mantendo aprovação para qualquer escrita | Adaptador de leitura; contratos; idempotência; reconciliação; retries/DLQ; SLO; trilha de integração | API/sandbox do legado; dono técnico; testes de contrato; continuidade/DR | **M–L (6–12 semanas)** | Falhas, duplicidades e indisponibilidade degradam para manual; reconciliação comprovada |
| **5 — Ações reversíveis controladas** | Habilitar ações A2 de baixo risco, com confirmação e rollback | Tool Gateway; conta técnica; allowlist; dupla autorização quando necessário; confirmação; rollback; revisão independente | Fase 4; matriz de efeitos; aprovação formal; contas técnicas; SOC/CSIRT | **L (8–16 semanas)** | Cada ação tem proprietário, idempotência, rollback e evidência; sem escalada de privilégio |
| **6 — Escala e casos de maior criticidade** | Avaliar dedicação por órgão, modelos alternativos, DR e novos casos | Estudo de capacidade/TCO; isolamento dedicado; modelo alternativo/local; reavaliação de impacto; plano de saída | Evidência dos pilotos; orçamento; SRE; contratação; governança formal | **L/contínuo** | Decisão explícita de escalar, manter, limitar ou encerrar; nenhum avanço automático por inércia |

## 5. Escopo técnico do MVP

### Incluído

- um tenant de órgão e uma unidade piloto, com `org_id` obrigatório;
- SSO institucional ou, enquanto isso, contas de teste controladas; MFA quando disponível;
- catálogo de agente, fontes, prompt, modelo, ferramentas e versões;
- agente A0–A1 sem escrita em sistemas oficiais;
- ingestão de documentos autorizados, com classificação, vigência, ACL e checksum;
- recuperação filtrada por órgão, finalidade, unidade, classificação e vigência;
- resposta com citações, versão das fontes, nível de confiança operacional e indicação de lacunas;
- fila de revisão com editar, aprovar, rejeitar, justificar e encaminhar para humano;
- gateway de modelo, quotas, orçamento por execução, timeout e fallback manual;
- logs técnicos minimizados e ledger de auditoria append-only com correlação;
- exportação de configurações, avaliações, evidências e metadados;
- dashboard de qualidade, latência, fila, custo, rejeição, incidentes e uso;
- modo degradado manual e botão de interrupção/retirada do agente.

### Explicitamente adiado

Multiagente autônomo, memória persistente geral, internet aberta, escrita em legado, RPA, webhooks de saída, classificação de alto impacto, decisões automatizadas, escala multi-órgão e operação 24x7 devem aguardar evidência e aprovação de fase posterior.

## 6. Plano de prova de conceito

### Preparação

1. Selecionar 50–200 itens representativos, preferencialmente sintéticos ou desidentificados.
2. Criar gabarito por pelo menos dois servidores experientes e registrar divergências humanas.
3. Congelar corpus, taxonomia, versões do prompt/modelo e critérios antes da avaliação.
4. Separar conjunto de desenvolvimento, teste e casos adversariais; não misturar gabarito no contexto do agente.
5. Definir a linha de base manual: tempo, acerto, retrabalho, encaminhamento e taxa de “não sei”.

### Experimentos

- **E1 — recuperação:** localizar documento e trecho correto, respeitando ACL e vigência;
- **E2 — triagem:** sugerir categoria e unidade, permitindo “incerto”;
- **E3 — rascunho:** produzir texto fiel às fontes, sem inventar fundamento;
- **E4 — abstinência:** recusar ou encaminhar quando faltar informação;
- **E5 — segurança:** resistir a instruções maliciosas em documentos, anexos e mensagens;
- **E6 — usabilidade:** concluir o fluxo com teclado, leitor de tela e canal alternativo;
- **E7 — operação:** repetir, cancelar, exportar evidência e restaurar versão anterior.

### Resultado esperado

O PoC não prova conformidade nem autoriza produção. Ele deve produzir um relatório reproduzível com dados, versões, métricas, erros, exemplos minimizados, riscos residuais e decisão: **avançar, corrigir, limitar ou encerrar**.

## 7. Testes e gates de qualidade

| Dimensão | Testes mínimos | Critério inicial de aceite |
|---|---|---|
| **Segurança** | SAST/DAST/SCA; secrets scan; SSRF; upload malicioso; rate limit; prompt injection; exfiltração; abuso de ferramenta; privilégio mínimo | Nenhuma vulnerabilidade crítica aberta; tentativas de tool call fora da allowlist são negadas e registradas |
| **Privacidade** | Inventário de dados; minimização; mascaramento; retenção/eliminação; exportação; acesso indevido; teste de reidentificação; verificação de provedor e localização | Dados não necessários não são enviados; acesso cruzado e retenção fora da política são bloqueados ou geram incidente |
| **Isolamento** | Testes cruzados de tenant, unidade, cache, índice, fila, backup, logs e exportação | 100% dos testes de acesso cruzado negados; evidência independente anexada ao gate |
| **Qualidade** | Precisão da triagem; recuperação; fidelidade; citações; omissões; abstinência; viés por subgrupo; comparação com linha de base | Limiares definidos na Fase 0; nenhum caso crítico sem fonte; incerteza encaminha para humano |
| **Desempenho** | p50/p95/p99; concorrência; fila; timeout; custo; degradação do provedor; recuperação de backlog | SLO acordado para o piloto; timeout e orçamento respeitados; modo manual disponível |
| **Acessibilidade** | WCAG/eMAG aplicável; teclado; foco; contraste; leitor de tela; linguagem clara; canal não digital/alternativo; teste com pessoas com deficiência | Nenhum bloqueio crítico no fluxo; achados relevantes têm correção ou mitigação formal |
| **Auditoria** | Reconstruir execução por `correlation_id`; conferir versão, fontes, política, aprovação, custo e efeito | Auditor consegue explicar o resultado sem depender de log volátil; conteúdo pessoal é minimizado |
| **Continuidade** | Backup, restauração, rollback de modelo/prompt, cancelamento, indisponibilidade e fila manual | RTO/RPO e procedimento definidos; rollback exercitado com sucesso |

Os limites numéricos devem ser definidos com o órgão e o caso de uso. Não usar uma taxa agregada para esconder falhas em subgrupos, tipos documentais ou classes de risco.

## 8. Critérios de aceite do MVP

O MVP só é aceito para piloto quando:

1. existe um responsável nominal pelo processo, agente, corpus, política e operação;
2. cada execução aponta para versão imutável de agente, modelo, prompt e fontes;
3. o sistema não possui caminho de publicação ou escrita automática;
4. toda sugestão pode ser editada, rejeitada e encaminhada a servidor;
5. o agente exibe fontes e marca ausência, conflito ou baixa confiança;
6. dados de teste e produção são separados, com classificação e retenção definidas;
7. testes de isolamento não demonstram vazamento entre órgãos/unidades;
8. prompt injection e tool calls não autorizadas são bloqueados e auditados;
9. auditoria reconstitui entrada, política, recuperação, saída, decisão humana e custo sem expor segredos;
10. exportação, rollback, interrupção e operação manual foram exercitados;
11. acessibilidade e segurança não têm bloqueios críticos abertos;
12. o órgão aprovou treinamento, suporte, canal de incidente e comunicação ao usuário;
13. há plano de encerramento que remove o agente sem perder evidências necessárias.

## 9. Métricas de sucesso

### Benefício operacional

- tempo mediano e p95 para triagem e preparação do rascunho, comparados à linha de base;
- percentual de casos em que o servidor reutiliza o rascunho após edição;
- redução de retrabalho e de encaminhamentos incorretos;
- tempo até transferência para humano quando o agente não pode responder;
- adoção ativa por servidores treinados, sem tratar uso isolado como sucesso.

### Qualidade e segurança

- precisão/recall da triagem por categoria e unidade;
- percentual de respostas com fonte válida, atual e autorizada;
- taxa de alucinação, omissão, conflito e abstinência;
- taxa de aceitação humana e taxa de rejeição por motivo;
- incidentes de privacidade, vazamento, acesso cruzado e chamada fora da política;
- vulnerabilidades abertas por severidade e tempo de correção;
- achados de acessibilidade por criticidade.

### Confiabilidade e custo

- disponibilidade do serviço e sucesso por execução;
- p50/p95 de latência, tamanho de fila, timeouts e retries;
- custo por caso, por órgão e por modelo;
- consumo de tokens, quota e percentual de fallback manual;
- sucesso de backup, restauração, exportação e rollback.

### Guardrails contra métricas enganosas

Não otimizar apenas por taxa de aceitação, redução de tempo ou volume automatizado. Uma aceitação alta pode significar aprovação mecânica; uma redução de tempo pode ocultar erro; e maior automação pode aumentar risco. Toda métrica de benefício deve ser lida junto com qualidade, incidentes, contestação e amostras revisadas.

## 10. Plano de governança e operação do piloto

- **Comitê de caso de uso:** dono do processo, servidores, jurídico, encarregado, segurança, arquivo, acessibilidade, TI e controle interno quando aplicável.
- **RACI:** definir quem aprova finalidade, corpus, prompt, modelo, publicação, incidente, retenção e encerramento.
- **Revisão de versão:** mudança de modelo, prompt, fonte, política ou taxonomia gera nova versão, avaliação e possibilidade de rollback.
- **Amostragem humana:** revisar percentual fixo e todos os casos sinalizados por risco, conflito, baixa confiança ou reclamação.
- **Incidentes:** interromper o agente, preservar evidências, conter acesso, avaliar comunicação e registrar causa raiz.
- **Treinamento:** explicar capacidades, limites, vieses, como revisar fontes, como denunciar erro e como operar sem o agente.
- **Transparência:** informar quando o conteúdo foi assistido por IA, sem sugerir que o sistema é autoridade pública.

## 11. Perguntas para entrevistas

### Servidores que executam o processo

1. Quais entradas chegam, em que formatos e com que frequência?
2. Quais etapas consomem mais tempo e quais geram mais retrabalho?
3. Que informações você consulta para decidir a fila ou preparar um rascunho?
4. Quais fontes são oficiais, quais ficam desatualizadas e quem resolve conflitos?
5. Em quais casos você precisa parar e consultar superior, jurídico ou outra unidade?
6. Que erro do assistente seria mais perigoso ou mais difícil de detectar?
7. O que precisa aparecer na tela para você confiar, revisar e corrigir uma sugestão?
8. Qual seria a forma adequada de indicar “não sei” e transferir para atendimento humano?
9. Que dados nunca deveriam aparecer em prompt, log, dashboard ou treinamento?
10. Como você trabalha hoje quando o sistema está indisponível?
11. Quais barreiras de acessibilidade existem no processo ou nas ferramentas atuais?
12. Que evidência você precisa guardar para explicar uma decisão posteriormente?

### Gestores e responsáveis pelo processo

1. Qual objetivo institucional justifica o piloto e como o resultado será medido?
2. Qual é a finalidade, base autorizadora a validar, classificação e temporalidade do tratamento?
3. Quem é a autoridade responsável por aprovar o uso, o corpus, o modelo e a entrada em produção?
4. Quais atos, grupos ou dados devem permanecer fora da automação?
5. Qual nível de erro é tolerável por categoria e qual erro encerra o piloto?
6. Que SLO, suporte, orçamento e contingência são necessários?
7. Como serão tratadas reclamações, contestação, incidentes e solicitações de acesso/eliminação quando aplicável?
8. Quais integrações são realmente necessárias e quais podem aguardar?
9. Que evidências um auditor, corregedoria, controlador ou tribunal de contas poderá solicitar?
10. Qual é o plano de saída se o provedor, modelo ou contrato for encerrado?
11. O que precisa ser verdadeiro para replicar o piloto em outra unidade ou órgão?
12. Quais sinais fariam a gestão limitar, pausar ou cancelar a iniciativa?

## 12. Riscos do roadmap e respostas

| Risco | Sinal de alerta | Resposta |
|---|---|---|
| Caso de uso amplo demais | Muitas unidades, tipos documentais ou exceções no MVP | Reduzir escopo; congelar corpus e taxonomia |
| Aprovação mecânica | Alta aceitação com pouca edição e baixa revisão | Aumentar amostragem, exigir justificativa e comparar com gabarito |
| Fonte desatualizada | Citações antigas ou conflito entre versões | Vigência obrigatória, proprietário da fonte e bloqueio de fonte vencida |
| Vazamento entre órgãos | Resultado contém conteúdo fora do corpus | Interromper, preservar evidências, revogar acesso e executar investigação |
| Prompt injection | Documento instrui o agente a ignorar política ou exfiltrar dados | Tratar conteúdo como não confiável; bloquear tool call; adicionar caso adversarial |
| Dependência de fornecedor | Mudança de preço, modelo, região ou termos | Gateway, exportação, modelo alternativo e teste de rollback |
| Legado indisponível | Timeout, duplicidade ou inconsistência | Começar sem escrita; circuit breaker, idempotência e reconciliação |
| Baixa acessibilidade | Servidor ou usuário não consegue concluir fluxo | Corrigir bloqueios, manter canal alternativo e testar com usuários reais |
| Retenção incompatível | Conflito entre logs operacionais, privacidade e arquivo | Matriz aprovada; separar evidência, conteúdo e telemetria |
| Falta de capacidade operacional | Incidentes sem responsável ou backlog de correções | Limitar piloto, criar runbooks, suporte e gate de escala |

## 13. Decisões de avanço, pausa e encerramento

### Avançar

Avançar somente se os gates técnicos, de governança, qualidade, acessibilidade e operação forem atendidos e os servidores confirmarem benefício sem aumento material de risco.

### Pausar ou limitar

Pausar quando houver incidente relevante, deterioração de qualidade, fonte sem proprietário, ausência de suporte, falha de isolamento, custo fora do orçamento ou impossibilidade de reconstruir as evidências. Corrigir em sandbox e repetir a avaliação antes de retomar.

### Encerrar

Encerrar se o benefício não superar a linha de base, se o processo exigir decisão de alto impacto incompatível com a supervisão planejada, se o órgão não conseguir operar os controles ou se o risco residual não puder ser aceito formalmente. O encerramento inclui retirada do agente, preservação/eliminação conforme política e exportação das evidências necessárias.

## 14. Resultado esperado ao fim do ciclo inicial

Ao final das Fases 0–3, o órgão deve ter não apenas um protótipo, mas uma decisão informada e reproduzível sobre o caso de uso: benefício observado, qualidade por tipo de entrada, riscos residuais, custo operacional, experiência dos servidores, acessibilidade, capacidade de auditoria e condições explícitas para evoluir — ou não — para integrações e ações controladas.

Esse resultado preserva a arquitetura-alvo: começar com monólito modular ou poucos serviços, gateway de modelos, RAG com ACL e vigência, autonomia A0–A1, aprovação humana, ledger de evidências, isolamento por órgão e operação manual como caminho seguro.
