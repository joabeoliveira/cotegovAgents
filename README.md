# Cotegov Agents

Plataforma em concepção para apoiar órgãos públicos brasileiros com agentes de IA
governados, auditáveis e supervisionados por pessoas.

## Status

Repositório na fase inicial de organização e definição. A recomendação de stack
está documentada, mas precisa ser validada e aprovada antes do scaffold da
aplicação.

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

- [Requisitos do produto](docs/product/requisitos-plataforma-agentes-orgaos-publicos.md)
- [Arquitetura de referência](docs/architecture/arquitetura-alvo-plataforma-agentes-setor-publico.md)
- [Stack recomendada](docs/architecture/stack-recomendada-cotegov-agents.md)
- [Roadmap do MVP e validação](docs/roadmap/roadmap-mvp-validacao-orgaos-publicos.md)
- [Análise funcional de referência](docs/research/analise-squados-rea-setor-publico.md)
- [Mapa público de arquitetura de referência](docs/research/relatorio-squados-arquitetura.md)

## Próximos passos de desenvolvimento

1. Validar o caso de uso piloto, responsáveis, dados permitidos e critérios de
   aceite com o órgão participante.
2. Validar a stack recomendada e registrar as decisões de implantação,
   identidade e persistência antes de criar o scaffold executável.
3. Implementar primeiro os limites de segurança, autorização, auditoria e
   avaliação; manter integrações de escrita desabilitadas no piloto.
4. Executar a prova offline com dados sintéticos ou desidentificados antes de
   qualquer uso com dados reais.

## Estrutura

```text
docs/
  architecture/  arquitetura e decisões técnicas
  product/       requisitos do produto
  research/      levantamentos e referências
  roadmap/       fases do MVP e validação
```

Arquivos de trabalho locais e não destinados ao compartilhamento ficam em
`.local/`, diretório ignorado pelo Git.
