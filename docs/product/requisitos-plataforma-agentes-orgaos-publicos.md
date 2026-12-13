# Requisitos para uma plataforma de agentes em órgãos públicos brasileiros

**Versão:** 1.0 — 13 de dezembro de 2026  
**Escopo:** levantamento preliminar para contratação, arquitetura e governança de uma plataforma de agentes de IA e automação para órgãos públicos no Brasil.

> **Premissa de evidência:** este documento define requisitos e critérios de verificação. Não presume que o SquadOS, ou qualquer outro produto, os atenda. Cada requisito deve ser classificado como `atendido`, `parcial`, `não atendido` ou `não evidenciado` mediante documentação, configuração demonstrável, teste ou auditoria independente.

## 1. Decisões de escopo que devem preceder a contratação

1. Identificar órgão controlador, operadores, suboperadores, encarregado e responsáveis funcionais por cada caso de uso.
2. Separar casos de uso de baixo risco — busca, classificação, rascunho e apoio interno — de casos que possam afetar direitos, benefícios, sanções, contratação pública, fiscalização, saúde, segurança ou acesso a serviços.
3. Definir quais dados podem ser processados: públicos, internos, pessoais, sensíveis, sigilosos, protegidos por segredo de justiça, estratégicos ou sujeitos a legislação setorial.
4. Definir se o agente somente recomenda, se pode executar operações reversíveis ou se pode iniciar atos administrativos. Atos com efeitos jurídicos devem exigir revisão e autorização humana.
5. Definir jurisdição, regime de contratação, requisitos de continuidade, retenção, auditoria, saída contratual e portabilidade antes de escolher fornecedor.

## 2. Requisitos funcionais

### RF-01 — Catálogo e ciclo de vida de agentes
A plataforma deve manter inventário de agentes, versões, finalidade, órgão responsável, proprietário funcional, modelo/provedor, ferramentas, bases consultadas, permissões, dados tratados, avaliações, data de aprovação, prazo de revisão e status de operação.

### RF-02 — Registro de finalidade e base legal
Cada agente e fluxo deve registrar finalidade, hipótese legal aplicável, categorias de titulares e dados, compartilhamentos, retenção e avaliação de necessidade. O desenho deve suportar registro das operações de tratamento e relatório de impacto quando aplicável, em linha com a LGPD.[1]

### RF-03 — Controle de ferramentas e ações
Deve ser possível permitir, negar e limitar individualmente acesso a APIs, bancos, arquivos, e-mail, sistemas legados, execução de código e operações de escrita. Ações destrutivas, irreversíveis, financeiras, disciplinares ou que produzam efeitos externos devem exigir confirmação humana forte e dupla autorização quando definido pelo órgão.

### RF-04 — Classificação e tratamento da informação
O agente deve receber a classificação do documento/dado e impedir que conteúdo seja enviado a agente, usuário, ferramenta ou ambiente incompatível. Deve suportar ao menos: público, interno, pessoal, pessoal sensível, reservado, secreto, ultrassecreto e categorias setoriais configuráveis. A classificação não pode ser inferida como decisão final sem validação responsável; a LAI e normas arquivísticas devem ser observadas.[2][3]

### RF-05 — Recuperação controlada e respostas fundamentadas
As respostas devem indicar fontes consultadas, versão/data do documento, trechos relevantes, nível de confiança e lacunas. O sistema deve distinguir documento normativo vigente de rascunho, conteúdo revogado e informação não verificada.

### RF-06 — Aprovação humana e escalonamento
Deve haver filas de revisão, prazos, responsáveis, justificativa da decisão, possibilidade de editar/rejeitar a sugestão e escalonamento por risco, incerteza, conflito normativo, dado sensível ou impacto sobre pessoa.

### RF-07 — Direitos dos titulares
A plataforma deve apoiar localização, consulta, correção, anonimização quando cabível, bloqueio, eliminação quando aplicável, oposição/revisão e exportação de informações relacionadas ao tratamento, respeitando exceções legais e os canais do órgão.

### RF-08 — Incidentes e resposta
Deve registrar, classificar, conter, preservar evidências e notificar responsáveis por incidentes. O fluxo deve permitir avaliação de risco e preparação da comunicação à ANPD e titulares quando os critérios regulatórios forem atendidos; a Resolução CD/ANPD nº 15/2024 prevê comunicação em até três dias úteis nos casos aplicáveis.[4][5]

### RF-09 — Auditoria e rastreabilidade
Cada interação deve possuir identificador correlacionável e registrar, com proteção contra alteração: usuário/serviço, órgão, agente e versão, modelo, prompt/instruções relevantes, contexto recuperado, ferramentas chamadas, entradas/saídas, decisões humanas, tempo, custo, erros e destino dos dados. Segredos e dados pessoais devem ser mascarados conforme política, sem destruir a evidência necessária.

### RF-10 — Gestão de identidade e acesso
Deve integrar identidade institucional, MFA, federação, ciclo de vida de contas, segregação de funções, RBAC e, quando necessário, ABAC baseado em órgão, unidade, classificação, finalidade, localização e horário. Acesso privilegiado deve ser temporário, justificado e auditável.

### RF-11 — Segregação entre órgãos e ambientes
Cada órgão deve possuir tenant lógico e, para dados de maior criticidade, opção de isolamento físico ou de chaves. O sistema deve impedir consulta cruzada, vazamento por memória/contexto, logs, embeddings, caches, backups, telemetria e suporte. Exportações entre órgãos exigem autorização, finalidade, base legal e trilha.

### RF-12 — Integração e interoperabilidade
Deve oferecer APIs documentadas, webhooks, filas, formatos abertos, versionamento, limites, idempotência, observabilidade e mecanismo de consentimento/autorização. Deve permitir integração com padrões e diretrizes governamentais aplicáveis, incluindo ePING e a Lei de Governo Digital, respeitando segurança, restrições legais e custo-benefício.[6]

### RF-13 — Integração com legados
Deve suportar adaptadores para APIs, bancos, arquivos, SOAP, filas, SFTP e interfaces assistidas quando inevitável, com conta técnica segregada, leitura preferencial, controle de transação, reconciliação, retentativas, circuit breaker e plano de retirada do legado.

### RF-14 — Gestão documental
Saídas que constituam documentos arquivísticos devem receber protocolo/metadados, classificação, temporalidade, restrição de acesso, preservação e destinação conforme instrumentos aplicáveis do órgão e orientações do Arquivo Nacional.[3]

### RF-15 — Transparência e prestação de contas
O órgão deve poder publicar, conforme a LAI e proteção de dados: finalidade dos agentes, responsável, tipos de uso, limitações, métricas, incidentes relevantes, decisões humanas, canais de contestação e histórico de compartilhamentos quando cabível. A Lei de Governo Digital prevê ferramentas claras de transparência e controle do tratamento de dados.[6]

### RF-16 — Acessibilidade e canais alternativos
Interfaces, documentos, alertas e fluxos devem atender à legislação de acessibilidade, eMAG/WCAG aplicável, navegação por teclado, leitores de tela, contraste, legendas, linguagem simples e alternativas não automatizadas. A acessibilidade de sítios e sistemas de governo é exigida pela Lei Brasileira de Inclusão.[7][8]

### RF-17 — Observabilidade, custos e quotas
Deve medir consumo por órgão, agente, unidade e caso de uso: tokens, chamadas, armazenamento, processamento, licenças, suporte e custo de integração. Deve permitir orçamento, quotas, alertas, rate limiting, desligamento seguro e comparação entre modelos.

## 3. Requisitos não funcionais

### RNF-01 — Segurança
Adotar defesa em profundidade, criptografia em trânsito e repouso, gestão de chaves sob controle institucional quando exigido, gestão de segredos, hardening, segmentação, EDR/WAF quando aplicável, varreduras, correção de vulnerabilidades, testes de restauração e resposta a incidentes. O fornecedor deve apresentar arquitetura, evidências de testes e responsabilidades compartilhadas.

### RNF-02 — Privacidade desde a concepção
Minimização, pseudonimização/anonimização quando possível, retenção configurável, exclusão verificável, bloqueio de uso para treinamento por padrão contratual, prevenção de prompt injection e exfiltração, e separação entre dados do órgão e dados de melhoria do fornecedor.

### RNF-03 — Soberania e localização
O contrato deve declarar localização de dados, backups, logs, processamento, suporte remoto e subcontratados; fluxos internacionais devem ser inventariados e submetidos à análise jurídica e de transferência internacional de dados. Deve existir opção de exportação em formato aberto e encerramento seguro do serviço.

### RNF-04 — Disponibilidade e continuidade
Definir SLO/SLA por criticidade, RTO/RPO, redundância, backup testado, recuperação regional, modo degradado/manual, manutenção comunicada, dependências externas e plano de continuidade do órgão. Agentes não podem ser ponto único de falha para serviço público essencial.

### RNF-05 — Desempenho e escalabilidade
Definir metas por caso de uso para latência, throughput, filas e concorrência, com testes representativos e limites conhecidos. A degradação deve ser previsível e não permitir que pressão de custo reduza controles de segurança.

### RNF-06 — Confiabilidade e qualidade
Avaliar alucinação, omissão, viés, toxicidade, robustez a entradas adversariais, estabilidade entre versões, qualidade de recuperação e comportamento fora de distribuição. Deve existir conjunto de testes versionado, critérios de aprovação e possibilidade de rollback.

### RNF-07 — Explicabilidade operacional
Não se exige explicação impossível do modelo, mas o sistema deve fornecer evidências operacionais: fontes, regras/políticas aplicadas, ferramentas usadas, versão, revisão humana, incerteza e motivo de bloqueio/negação.

### RNF-08 — Portabilidade e reversibilidade
O órgão deve exportar configurações, agentes, prompts, políticas, logs, avaliações, documentos/metadados e dados em formatos documentados. Deve ser possível trocar modelo/provedor sem reescrever todo o domínio.

### RNF-09 — Acessibilidade, usabilidade e linguagem
Testes com pessoas com deficiência e perfis de baixa alfabetização digital devem fazer parte da aceitação. Interfaces devem evitar dependência de cor, oferecer linguagem clara e indicar quando o usuário interage com automação.

### RNF-10 — Custos previsíveis
O TCO deve incluir implantação, migração, integração, licenças, modelos, armazenamento, logs, segurança, suporte, treinamento, auditoria, contingência e saída. O contrato deve prever reajuste, limites de consumo, auditoria de faturamento e proteção contra lock-in econômico.

## 4. Governança humana e prestação de contas

- Criar comitê multidisciplinar com TI, segurança, proteção de dados, arquivo, jurídico, negócio, acessibilidade, controle interno e representantes dos usuários afetados.
- Manter registro de decisão para cada agente: problema, alternativas, avaliação de impacto, riscos, base legal, responsável e data de revisão.
- Definir matriz de risco e níveis de autonomia; nenhum agente deve ser a autoridade final em decisões que afetem direitos sem fundamento legal, procedimento adequado e revisão humana.
- Implantar canal de contestação, correção e atendimento humano; registrar reclamações e tempos de resposta.
- Realizar avaliação antes de produção, revisão periódica, avaliação após mudança de modelo/dados/prompt e retirada quando desempenho ou risco ultrapassar limiar.
- Publicar documentação compatível com transparência pública, preservando sigilo legal, segurança e dados pessoais.

## 5. Riscos principais e controles mínimos

| Risco | Consequência | Controle mínimo / evidência |
|---|---|---|
| Alucinação ou fonte desatualizada | decisão ou orientação incorreta | RAG com fontes versionadas, citações, testes e revisão humana |
| Prompt injection/exfiltração | vazamento ou ação indevida | isolamento de contexto, validação de ferramentas, allowlist, testes adversariais |
| Vazamento entre órgãos | violação de sigilo/LGPD | testes de isolamento, chaves/tenants, logs e revisão independente |
| Uso secundário pelo fornecedor | perda de controle sobre dados | contrato explícito, bloqueio de treinamento, auditoria e eliminação verificável |
| Automação de ato indevido | dano a direitos e responsabilização | limites de autonomia, aprovação humana e trilha de decisão |
| Dependência de provedor/modelo | indisponibilidade e lock-in | abstração de modelos, exportação, plano alternativo e modo manual |
| Custo imprevisível | inviabilidade orçamentária | quotas, alertas, medição por caso de uso e orçamento de pico |
| Ataque ou comprometimento de conta privilegiada | alteração/exfiltração | MFA, acesso just-in-time, segregação e gravação de sessões |
| Classificação errada | exposição ou retenção indevida | política do órgão, validação humana, retenção e revisão arquivística |
| Viés/discriminação | tratamento desigual | testes por subgrupos, métricas, supervisão e canal de contestação |
| Perda de documentos/logs | impossibilidade de prestar contas | retenção, WORM/imutabilidade quando exigida, backup e restauração testada |

## 6. Restrições regulatórias e pontos para validar com assessoria jurídica

1. Qual é a competência legal do órgão para cada tratamento e compartilhamento? Não usar consentimento como solução automática para atividade pública.
2. Quem é controlador, operador, suboperador e encarregado em cada fluxo? Como serão distribuídas responsabilidades e indenização?
3. O caso de uso envolve dado sensível, criança/adolescente, saúde, segurança pública, processo disciplinar, tributário, segredo de justiça ou outra legislação setorial?
4. O tratamento exige relatório de impacto, consulta à ANPD, avaliação de risco ou norma interna específica?
5. Há transferência internacional, suporte fora do Brasil, subcontratação, acesso administrativo do fornecedor ou uso de modelos hospedados no exterior?
6. Como conciliar LGPD, LAI, sigilos legais, transparência algorítmica, defesa do administrado, processo administrativo e direitos de revisão?
7. Quais documentos e logs são arquivísticos, qual temporalidade e qual destinação? A eliminação automatizada é juridicamente autorizada?
8. O agente poderá apenas auxiliar ou praticar ato administrativo? Quais atos exigem assinatura, competência e motivação de agente público?
9. Quais regras de contratação pública, segurança da informação, continuidade, auditoria, subcontratação, propriedade intelectual e recebimento devem constar do edital/contrato?
10. Quais requisitos de acessibilidade, atendimento ao cidadão e canais não digitais são obrigatórios no serviço específico?
11. Quais normas internas do ente federativo, tribunais de contas, controladorias e autoridade setorial incidem além das leis federais?

## 7. Critérios de sucesso e aceite

A implantação só deve ser aceita quando, em ambiente representativo:

- 100% dos agentes em produção têm proprietário, finalidade, dados, base legal, versão, risco, permissões e data de revisão registrados.
- 100% das chamadas de ferramenta e ações externas são correlacionáveis a identidade, órgão, agente, versão e decisão humana quando exigida.
- Testes independentes não demonstram acesso cruzado entre órgãos, ambientes ou classificações proibidas.
- Casos de dados pessoais têm inventário, retenção, atendimento de direitos, evidência de eliminação/bloqueio e fluxo de incidente testado.
- Restauração de backup, failover, rollback de modelo e operação manual foram executados dentro dos RTO/RPO definidos.
- O conjunto de avaliação atinge limiares aprovados de factualidade, recuperação, viés, robustez, acessibilidade e segurança; os limiares variam por caso de uso e são aprovados pelo comitê.
- O custo real por transação e por órgão permanece dentro do orçamento aprovado, inclusive no pico e com contingência.
- Usuários e cidadãos conseguem identificar a automação, contestar o resultado e obter atendimento humano quando aplicável.
- O órgão consegue exportar dados, configurações, logs e evidências e encerrar o contrato sem perda de continuidade.
- Não há alegação de conformidade do SquadOS sem evidência rastreável por requisito; a matriz de conformidade deve anexar testes, documentos, versões e limitações.

## 8. Evidências exigidas de qualquer produto, inclusive SquadOS

1. Arquitetura e fluxo de dados atualizados.
2. Matriz de controles/requisitos com status e evidência reproduzível.
3. Relatórios de testes de segurança, isolamento, acessibilidade, desempenho, recuperação e qualidade.
4. Documentação de retenção, localização, subcontratados, treinamento de modelos, suporte e eliminação.
5. Contratos/DPA, SLA, RTO/RPO, política de incidentes e procedimento de auditoria.
6. Demonstração em ambiente de homologação com dados sintéticos e cenários de falha.
7. Exportação e restauração verificadas por equipe do órgão.
8. Declaração explícita das capacidades ausentes, limitações conhecidas e dependências externas.

## Fontes normativas e técnicas consultadas

[1] Lei nº 13.709/2018 — LGPD, texto compilado: https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm  
[2] Lei nº 12.527/2011 — Lei de Acesso à Informação: https://planalto.gov.br/ccivil_03/_ato2011-2014/2011/lei/l12527.htm  
[3] Arquivo Nacional — Gestão de documentos e instrumentos de classificação/temporalidade: https://www.gov.br/arquivonacional/pt-br/servicos/gestao-de-documentos  
[4] ANPD — Regulamento de Comunicação de Incidente de Segurança, Resolução CD/ANPD nº 15/2024: https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-aprova-o-regulamento-de-comunicacao-de-incidente-de-seguranca  
[5] ANPD — procedimento de comunicação de incidente: https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis  
[6] Lei nº 14.129/2021 — Governo Digital: https://planalto.gov.br/ccivil_03/_ato2019-2022/2021/lei/l14129.htm  
[7] Lei nº 13.146/2015 — Lei Brasileira de Inclusão: https://planalto.gov.br/ccivil_03/_ato2015-2018/2015/lei/l13146.htm  
[8] Governo Digital — Modelo de Acessibilidade em Governo Eletrônico (eMAG): https://www.gov.br/governodigital/pt-br/acessibilidade-e-usuario/acessibilidade-digital/modelo-de-acessibilidade
