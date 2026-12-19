# Descoberta do MVP — triagem interna e rascunho de encaminhamento

**Estado:** protótipo para desenvolvimento e testes; apresentação institucional futura  
**Atualizado em:** 18 de dezembro de 2026  
**Referência:** Fase 0 do [roadmap do MVP](../roadmap/roadmap-mvp-validacao-orgaos-publicos.md)

Este registro orienta a construção e a demonstração do protótipo. O desenvolvimento e os testes podem avançar com materiais públicos e dados sintéticos, sem aguardar reuniões ou aprovações institucionais. Os campos da seção de piloto são referências para uma eventual adoção futura.

## Caso de uso escolhido

**Triagem de solicitações internas e rascunho de encaminhamento.** A pessoa servidora fornece uma solicitação ou documento de entrada; o sistema poderá sugerir resumo, classificação segundo uma taxonomia configurada, unidade/fila provável, pendências e rascunho de encaminhamento para revisão humana.

**Órgão para apresentação futura:** Prefeitura Municipal de Pitanga, Paraná, indicada pelo responsável pelo projeto. A denominação oficial consta no [portal oficial](https://pitanga.pr.gov.br/). O protótipo será desenvolvido e testado antes da apresentação.

**Unidade sugerida para apresentação:** Secretaria de Gestão Pública, conforme indicação do responsável pelo projeto.

**Estado da escolha:** cenário de teste e demonstração definido. O fluxo será representado com exemplos sintéticos e informações públicas disponíveis no portal municipal; detalhes operacionais poderão ser refinados depois da apresentação.

## Diretriz para desenvolvimento e uso de informações públicas

- Construir, testar e demonstrar o protótipo é o trabalho atual; não depende de autorização da Prefeitura a cada etapa.
- Usar páginas institucionais, serviços, contatos, normas e outros materiais publicados em canais oficiais como referências para a demonstração.
- Criar solicitações de exemplo com dados fictícios. A informação ser pública sobre um serviço não torna automaticamente público todo registro individual produzido durante sua execução.
- A LAI estabelece a publicidade como regra e prevê hipóteses específicas de restrição; a LGPD também se aplica ao tratamento de dados pessoais, inclusive os acessíveis publicamente. Portanto, evitar incorporar dados pessoais de cidadãos em exemplos quando dados sintéticos atendem ao teste. [LAI, art. 31](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2011/lei/l12527.htm); [ANPD/CGU, Guia de Transparência e Proteção de Dados](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-transparencia-e-protecao-de-dados.pdf/%40%40display-file/file).
- Revisão humana é uma característica do fluxo que o protótipo demonstra: sugestões ficam editáveis antes de uma decisão ou encaminhamento. Isso não cria uma etapa de autorização para desenvolver o protótipo.
- Requisitos de integração, operação oficial, tratamento de dados de casos reais e eventual implantação serão tratados quando e se a Prefeitura decidir avançar após a apresentação.

## Limites propostos para a primeira versão

- Autonomia limitada a consulta e assistência: resumir, sugerir classificação/encaminhamento e preparar rascunho editável.
- Toda saída é uma sugestão. Uma pessoa responsável precisa revisar, editar, aprovar ou rejeitar.
- Sem envio ou publicação externa, protocolo, movimentação formal de processo, escrita em sistema legado ou decisão que afete direitos.
- Usar informações públicas de canais oficiais e fontes identificadas na demonstração; exemplos de solicitações serão sintéticos.
- O protótipo demonstra apoio à triagem, sem realizar encaminhamentos ou ações em sistemas municipais.
- Apresentar o sistema como protótipo do projeto, sem sugerir que já foi adotado ou validado pelo Município.
- Diante de fonte ausente ou conflitante, baixa confiança, dado fora do escopo ou falha técnica, encaminhar para tratamento manual.

Estes limites seguem o escopo A0–A1 do roadmap para que a demonstração se concentre em sugestões e rascunhos revisáveis.

## Decisões pendentes e responsáveis

| Decisão | Estado | Responsável por validar |
|---|---|---|
| Cenário de demonstração | Triagem interna e rascunho de encaminhamento | Responsável pelo projeto |
| Materiais de referência | Portal e páginas públicas da Prefeitura de Pitanga | Responsável pelo projeto |
| Exemplos de solicitações | Dados sintéticos | Equipe de desenvolvimento |
| Taxonomia demonstrativa | A definir durante a construção, identificada como ilustrativa | Equipe de desenvolvimento |
| Escopo institucional, operação e integração | Considerar após a apresentação, se houver interesse em avançar | Prefeitura e responsáveis do projeto |

## Plano da PoC offline

Para avaliar a demonstração, preparar um conjunto pequeno de exemplos sintéticos e critérios observáveis:

1. Criar solicitações fictícias representativas do cenário demonstrado.
2. Definir resultados esperados para conferir resumo, sugestão de categoria, encaminhamento e rascunho.
3. Registrar versões do protótipo, dos materiais públicos consultados e dos critérios de avaliação.
4. Incluir exemplos com informação ausente ou ambígua para demonstrar quando o sistema deve sinalizar incerteza.
5. Revisar o resultado e registrar defeitos para orientar as próximas iterações.

**Estado:** próxima etapa de implementação. Os exemplos e critérios serão criados como parte da demonstração, sem depender de avaliadores institucionais.

## Gate para iniciar a PoC de demonstração

- [x] Cenário e fluxo de demonstração delimitados pelo responsável do projeto.
- [x] Dados de solicitações definidos como sintéticos.
- [x] Materiais públicos do portal municipal definidos como referências possíveis.
- [x] Taxonomia ilustrativa demonstrada no protótipo; critérios de qualidade seguem em preparação.
- [x] Escopo A0–A1: o protótipo sugere e prepara rascunhos editáveis.

## Gate para eventual piloto institucional

- [ ] Projeto apresentado à Prefeitura e interesse institucional confirmado.
- [ ] Unidade participante, dono do processo e responsáveis formalmente definidos.
- [ ] Finalidade, hipótese autorizadora, classificação, retenção e dados aprovados.
- [ ] Corpus e taxonomia autorizados pelo órgão.
- [ ] Segurança, privacidade, acessibilidade, suporte e operação aprovados.
- [ ] Plano de piloto e critérios de aceite aprovados antes de qualquer uso real.

## Gate para avançar da demonstração ao MVP assistido institucional

O protótipo pode ser implementado e demonstrado com solicitações sintéticas e informações públicas. Decisões sobre integração municipal, operação oficial e dados reais pertencem a uma etapa futura, caso o projeto avance após a apresentação.

## Histórico de decisões

| Data | Decisão ou atualização | Origem |
|---|---|---|
| 18/12/2026 | Protótipo web recebeu fluxo local de demonstração com solicitação sintética, classificação ilustrativa, rascunho editável e ações de revisão; usa regras de palavras-chave e não salva os dados. | Implementação em `apps/web/src/components/triage-demo.tsx` |
| 18/12/2026 | Caso de uso inicial escolhido: triagem de solicitações internas e rascunho de encaminhamento. A escolha não representa autorização de órgão ou aprovação para dados reais. | Definição do responsável pelo projeto |
| 18/12/2026 | Desenvolvimento e testes do protótipo definidos como próximos passos sem dependência de aprovação institucional. Usar solicitações sintéticas e informações públicas para a apresentação futura à Prefeitura de Pitanga; Secretaria de Gestão Pública sugerida. | Definição do responsável pelo projeto; [portal oficial](https://pitanga.pr.gov.br/) |
