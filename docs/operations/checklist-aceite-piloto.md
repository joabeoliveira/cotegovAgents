# Checklist de Aceite Institucional do Piloto — Cotegov Agents

**Versão:** 1.0  
**Base normativa do projeto:** Seção 8 (*Critérios de aceite do MVP*) de [roadmap-mvp-validacao-orgaos-publicos.md](../roadmap/roadmap-mvp-validacao-orgaos-publicos.md).  
**Finalidade:** Documentar, de forma verificável e auditável, o atendimento aos requisitos técnicos já implementados na plataforma e às decisões/homologações institucionais obrigatórias antes da liberação do piloto em unidade pública.

---

## Como usar este checklist

- Cada item abaixo corresponde diretamente aos **13 critérios de aceite da Seção 8** do roadmap.
- **Evidência na plataforma** indica o recurso atualmente disponível no Cotegov Agents para coleta de prova.
- **Pendência institucional** indica o que **não pode ser suprido apenas por software** e exige aprovação formal, integração ou assinatura do órgão parceiro.
- O piloto só deve ser autorizado quando todos os itens aplicáveis estiverem marcados como **Aprovado** com responsável e data registrados.

---

## 1. Matriz de Aceite (Alinhada à Seção 8 do Roadmap)

| # | Critério de Aceite (Seção 8) | Recurso / Evidência Disponível no App | Requer Assinatura / Ação Institucional | Status | Responsável / Data |
|---|---|---|---|---|---|
| **1** | Existe responsável nominal pelo processo, agente, corpus, política e operação. | Cadastro de configurações da organização em `/configuracoes`. | **Sim** — Portaria ou Termo de Experimento nomeando Patrocinador, Dono do Processo, Curador do Corpus, DPO e Responsável de TI. | `[ ] Pendente` | |
| **2** | Cada execução aponta para versão imutável de agente, modelo, prompt e fontes. | Metadados de versão e fontes nas respostas dos agentes; controle de versão/revisão no Cérebro (`/cerebro`); configuração explícita de `AI_MODEL`. | **Sim** — Congelamento formal da versão do corpus, taxonomia e modelo homologado antes do início do piloto. | `[ ] Pendente` | |
| **3** | O sistema não possui caminho de publicação ou escrita automática em sistemas oficiais. | Arquitetura Nível A0–A1 somente leitura; ausência de escrita automática em legado ou envio externo sem confirmação humana. | **Sim** — Validação da área de TI/Segurança confirmando que o escopo do piloto permanece sem integração de escrita. | `[ ] Pendente` | |
| **4** | Toda sugestão pode ser editada, rejeitada e encaminhada a servidor. | Fluxo de revisão humana nas Filas (`/filas`) e rascunhos editáveis com revisão obrigatória. | **Sim** — Validação prática com servidores da unidade piloto confirmando o fluxo de edição e encaminhamento. | `[ ] Pendente` | |
| **5** | O agente exibe fontes e marca ausência, conflito ou baixa confiança. | Citações estruturadas vinculadas às páginas do Cérebro (`/cerebro`) e verificação automatizada em `/configuracoes` -> **Avaliação A0** (exportável em `.md` e `.json`). | **Sim** — Revisão amostral do relatório de Avaliação A0 pelo Dono do Processo. | `[ ] Pendente` | |
| **6** | Dados de teste e produção são separados, com classificação e retenção definidas. | Configuração de retenção em `/configuracoes` e separação via `DATABASE_URL` por ambiente. | **Sim** — Definição da matriz de classificação da informação, temporalidade arquivística e aprovação do DPO/Arquivo. | `[ ] Pendente` | |
| **7** | Testes de isolamento não demonstram vazamento entre órgãos/unidades. | Separação por ambiente/instância e controles de perfil em `/configuracoes` -> **Observabilidade & RBAC**. | **Sim** — Evidência de teste de isolamento no ambiente do órgão e definição da política de acesso por unidade. | `[ ] Pendente` | |
| **8** | Prompt injection e tool calls não autorizadas são bloqueados e auditados. | Bateria de verificação em `/configuracoes` -> **Avaliação A0** (`/api/v1/bots/eval-report`, export `.md`/`.json`) e registro em **Trilha de Auditoria**. | **Sim** — Homologação de segurança da informação sobre o relatório de testes adversariais. | `[ ] Pendente` | |
| **9** | Auditoria reconstitui entrada, política, recuperação, saída, decisão humana e custo sem expor segredos. | `/configuracoes` -> **Trilha de Auditoria** (exportável em `.csv` e `.json`), `/configuracoes` -> **Observabilidade & RBAC** e `/api/v1/metrics`; segredos isolados no backend (`CONNECTOR_SECRET_KEY`, `AI_API_KEY`). | **Sim** — Validação por Controle Interno / Auditoria de que os artefatos exportados atendem às exigências de rastreabilidade. | `[ ] Pendente` | |
| **10** | Exportação, rollback, interrupção e operação manual foram exercitados. | Exportações `.md`/`.json`/`.csv` em `/configuracoes`; procedimentos documentados em [runbook-operacao-piloto.md](./runbook-operacao-piloto.md). | **Sim** — Registro de exercício prático (simulado) de backup/restore, kill-switch e fallback manual pela equipe de TI. | `[ ] Pendente` | |
| **11** | Acessibilidade e segurança não têm bloqueios críticos abertos. | Navegação por teclado, alto contraste e estrutura semântica na interface web; ausência de segredos no frontend. | **Sim** — Verificação de acessibilidade (eMAG/WCAG) com usuários reais e parecer de segurança sem pendências críticas. | `[ ] Pendente` | |
| **12** | O órgão aprovou treinamento, suporte, canal de incidente e comunicação ao usuário. | Aviso explícito de caráter assistivo (Nível A0) na interface. | **Sim** — Plano de treinamento dos servidores, janela de suporte, canal de incidentes LGPD/A0 e comunicado de transparência aprovados. | `[ ] Pendente` | |
| **13** | Há plano de encerramento que remove o agente sem perder evidências necessárias. | Exportação portátil de **Avaliação A0** (`.md`/`.json`), **Trilha de Auditoria** (`.csv`/`.json`) e backup lógico PostgreSQL (`pg_dump`). | **Sim** — Aprovação formal dos critérios de pausa/encerramento e destino arquivístico das evidências exportadas. | `[ ] Pendente` | |

---

## 2. Itens que Exigem Decisão e Assinatura Institucional Obrigatória

Mesmo com a plataforma tecnicamente pronta para piloto controlado, os itens abaixo **dependem exclusivamente do órgão público** e devem constar no dossiê de abertura:

1. **Autenticação Institucional (SSO / IdP e MFA):**
   - Integração com o provedor de identidade do órgão (ex.: Gov.br, Azure AD/Entra ID, Keycloak ou Google Workspace institucional) ou aprovação formal do uso temporário de contas controladas de piloto com MFA.
   - Mapeamento oficial dos papéis RBAC (administrador, curador, revisor/servidor, auditor) com a área de gestão de acessos.
2. **Patrocinadores e Governança Nominal (RACI):**
   - Designação formal de **Patrocinador Executivo**, **Dono do Processo**, **Curador do Corpus**, **Encarregado de Dados (DPO)** e **Responsável Técnico de TI**.
   - Definição formal de limiares de erro aceitáveis e gatilhos de pausa/encerramento.
3. **Treinamento e Operação Assistida:**
   - Realização de capacitação obrigatória dos servidores participantes sobre limites da IA (Nível A0), revisão obrigatória de fontes, prevenção à aprovação mecânica e procedimento de contingência manual.
   - Definição da rotina de amostragem humana semanal e canal formal para relato de erros ou incidentes.
4. **Parecer Jurídico, LGPD e Segurança:**
   - Validação da finalidade, base legal, política de retenção e autorização do provedor/região do modelo escolhido (`AI_PROVIDER` / `AI_MODEL`), ou decisão pelo modo `local_rules` offline.

---

## 3. Evidências Mínimas a Anexar ao Dossiê de Aceite

Antes da assinatura final, anexar ao processo administrativo do piloto:

- [ ] Relatório de **Avaliação A0** exportado de `/configuracoes` (`avaliacao-a0.md` e `avaliacao-a0.json`).
- [ ] Amostra da **Trilha de Auditoria** exportada de `/configuracoes` (`auditoria.csv` e `auditoria.json`).
- [ ] Captura/resumo do painel **Observabilidade & RBAC** (`/configuracoes`) e resposta `200 OK` de `/health` e `/ready`.
- [ ] Comprovante de execução do simulado de backup/restauração PostgreSQL e kill-switch ([runbook-operacao-piloto.md](./runbook-operacao-piloto.md)).
- [ ] Lista de presença do treinamento dos servidores e termo de designação dos responsáveis.

---

## 4. Termo de Assinatura do Aceite do Piloto

| Papel Institucional | Nome / Matrícula | Decisão (`Aprovado` / `Com Ressalvas` / `Rejeitado`) | Data | Assinatura |
|---|---|---|---|---|
| Patrocinador do Piloto | | | | |
| Dono do Processo | | | | |
| Encarregado de Dados (DPO) | | | | |
| Segurança da Informação / TI | | | | |
| Controle Interno / Auditoria (quando aplicável) | | | | |
