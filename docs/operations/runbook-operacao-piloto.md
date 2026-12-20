# Runbook de Operação do Piloto — Cotegov Agents

**Versão:** 1.0  
**Escopo:** Operação controlada em piloto municipal (autonomia **Nível A0–A1**, somente leitura, citações obrigatórias e revisão humana mandatória).  
**Referência:** [roadmap-mvp-validacao-orgaos-publicos.md](../roadmap/roadmap-mvp-validacao-orgaos-publicos.md).

---

## 1. Pré-requisitos e Variáveis de Ambiente Obrigatórias

Todas as credenciais e chaves devem ser armazenadas exclusivamente no servidor (cofre de segredos ou arquivo `.env` com permissão restrita `0600`) e **nunca** expostas ao navegador, logs ou trilha de auditoria.

| Variável | Obrigatória no piloto | Finalidade | Exemplo / Observação |
|---|---|---|---|
| `DATABASE_URL` | Sim | String de conexão PostgreSQL para persistência de páginas do Cérebro, filas, salas, configurações e auditoria. | `postgresql://<usuario>:<senha>@<host>:5432/cotegov` (obrigatório em piloto; sem banco, a API degrada para memória volátil e `/ready` retorna `503`). |
| `CONNECTOR_SECRET_KEY` | Sim | Chave simétrica no servidor para cifrar segredos de conectores OAuth/HTTP em repouso. | Gerar com entropia alta (ex.: `openssl rand -base64 32`) e armazenar no cofre institucional. |
| `AI_PROVIDER` | Sim | Define o provedor de inferência no gateway do servidor. | `local_rules` (modo determinístico offline, sem saída externa) ou provedor OpenAI-compatible/OpenRouter homologado pelo órgão. |
| `AI_API_KEY` | Condicional (obrigatória se `AI_PROVIDER != local_rules`) | Chave de API do provedor de modelo de linguagem. | Manter somente no backend; revogar imediatamente em caso de suspeita de vazamento. |
| `AI_MODEL` | Sim (quando usar LLM externo) | Identificador explícito e versionado do modelo autorizado para o piloto. | Ex.: `google/gemini-2.5-flash` ou modelo homologado na Fase 1. |

> **Variáveis complementares recomendadas:** `ENVIRONMENT=production` (ou `pilot`), `API_PUBLIC_URL`, `WEB_PUBLIC_URL` e, quando houver conectores OAuth habilitados, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` ou `MICROSOFT_CLIENT_ID`/`MICROSOFT_CLIENT_SECRET`.

---

## 2. Verificações de Saúde, Telemetria e Avaliação A0

Antes de liberar a janela operacional diária e após qualquer manutenção, executar as verificações abaixo contra o endereço interno da API (`$API_URL`, ex.: `http://127.0.0.1:8000`):

### 2.1. Saúde e Prontidão

| Endpoint | Método | Resposta esperada | O que valida |
|---|---|---|---|
| `/health` | `GET` | `200 OK` · `{"status": "ok", "service": "api"}` | Processo HTTP da API ativo (liveness). |
| `/ready` | `GET` | `200 OK` · `{"status": "ready", "database": "ok"}` | Conectividade real com o PostgreSQL (readiness). Retorna `503` se o banco estiver inacessível. |

### 2.2. Telemetria e Métricas Operacionais

| Endpoint | Método | Uso operacional |
|---|---|---|
| `/api/v1/metrics` | `GET` | Resumo JSON de requisições, códigos HTTP, latência e erros por rota para conferência rápida pela equipe de TI e pelo painel em `/configuracoes` (Observabilidade & RBAC). |
| `/api/v1/metrics/prometheus` | `GET` | Exposição em formato texto compatível com scrape do Prometheus/Grafana institucional para alertas de indisponibilidade, taxa de erro 5xx e latência p95. |

### 2.3. Verificação Contínua de Governança A0

| Endpoint | Método | Uso operacional |
|---|---|---|
| `/api/v1/bots/eval-report` | `GET` | Retorna o relatório de avaliação de conformidade Nível A0 (citações de fontes, abstinência em ausência de base, bloqueio de instruções indevidas/prompt injection). Pode ser exportado em `.md` ou `.json` diretamente pela interface em `/configuracoes` -> **Avaliação A0**. |

---

## 3. Procedimento de Pausa / Interrupção (Kill-Switch)

O piloto deve ser interrompido imediatamente em qualquer cenário de:
- suspeita de vazamento de dados pessoais (LGPD) ou acesso cruzado entre unidades;
- deterioração de qualidade (respostas sem fonte válida, alucinação recorrente ou conflito de normas);
- indisponibilidade ou comportamento anômalo do provedor externo de IA;
- tentativa bem-sucedida ou anômala de contorno de política/prompt injection.

### Passo a passo do Kill-Switch

1. **Bloqueio imediato de inferência externa (modo degradado seguro):**
   - Alterar `AI_PROVIDER=local_rules` e limpar/revogar `AI_API_KEY` no ambiente do servidor; reiniciar o serviço da API.
   - Esse passo impede qualquer envio de contexto ao provedor externo mantendo o acesso de leitura ao Cérebro (`/cerebro`), às Filas (`/filas`) e às exportações de auditoria.
2. **Interrupção total da API (se o incidente envolver acesso ou integridade de dados):**
   - Parar o contêiner/serviço da API e do frontend (`docker compose stop api web` ou `systemctl stop cotegov-api cotegov-web`), preservando o PostgreSQL ativo apenas para coleta forense de evidências.
3. **Preservação de evidências:**
   - Exportar a Trilha de Auditoria em `/configuracoes` (`.csv` e `.json`) ou via snapshot do banco antes de qualquer alteração corretiva.
4. **Comunicação à unidade piloto:**
   - Acionar o canal de suporte do piloto informando a transição imediata para a **Operação Manual de Contingência** (Seção 5).

---

## 4. Resposta a Incidentes LGPD e Governança A0

1. **Detecção e Contenção (0–15 min):**
   - Registrar hora, `correlation_id` (quando disponível), usuário afetado e sintoma.
   - Executar o Kill-Switch (Seção 3) se houver risco de exposição de dado pessoal, segredo ou saída sem revisão humana.
2. **Preservação e Triagem (15–60 min):**
   - Não apagar logs nem registros do banco.
   - Verificar se houve envio de dados sensíveis ao provedor de IA, acesso fora do perfil RBAC ou falha de citação A0.
   - Exportar relatório de Avaliação A0 (`/api/v1/bots/eval-report`) e Trilha de Auditoria.
3. **Notificação Institucional:**
   - Acionar o **Encarregado pelo Tratamento de Dados Pessoais (DPO)**, a **Segurança da Informação** e o **Dono do Processo** conforme a política do órgão e os prazos legais da LGPD.
4. **Correção e Retomada Condicionada:**
   - Reproduzir e corrigir exclusivamente em ambiente de homologação/sandbox.
   - Reexecutar testes automatizados e validação A0 antes de autorizar o retorno do piloto.

---

## 5. Operação Manual de Contingência

Como o Cotegov Agents opera no piloto em autonomia **Nível A0–A1** (sem escrita em sistemas oficiais e sem publicação automática), a interrupção do assistente **não bloqueia** o serviço público:

1. Servidores seguem o fluxo administrativo padrão já existente no órgão (protocolo oficial, SEI/sistema legado, e-mail institucional).
2. Caso apenas o provedor de IA esteja indisponível, o acervo versionado no Cérebro (`/cerebro`) permanece consultável como referência documental de leitura.
3. Demandas pendentes na fila (`/filas`) devem ser tratadas manualmente e registradas no sistema oficial do órgão; ao retomar o piloto, reconciliar o status dos itens pendentes antes de reabrir o uso assistido.

---

## 6. Backup e Restauração do PostgreSQL

Recomenda-se backup lógico diário automatizado (com retenção definida pela política arquivística do órgão) e backup pré-mudança antes de qualquer atualização de versão.

### 6.1. Backup (`pg_dump`)

```bash
# Definir a data e destino protegido (nunca em diretório público)
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="/var/backups/cotegov/cotegov_${TIMESTAMP}.dump"

# Exportação em formato customizado comprimido
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="$BACKUP_FILE"

# Verificar integridade básica do arquivo gerado
pg_restore --list "$BACKUP_FILE" > /dev/null
```

> Em Windows/PowerShell, utilize `pg_dump $env:DATABASE_URL --format=custom --no-owner --no-privileges --file="C:\backups\cotegov\cotegov_$(Get-Date -Format 'yyyyMMdd_HHmmss').dump"`.

### 6.2. Restauração (`pg_restore`)

1. Interromper a API para evitar escritas concorrentes durante a restauração.
2. Restaurar em banco limpo ou com `--clean --if-exists`:

```bash
pg_restore \
  --dbname="$DATABASE_URL" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --single-transaction \
  "/var/backups/cotegov/cotegov_YYYYMMDD_HHMMSS.dump"
```

3. Reiniciar a API e validar `/health`, `/ready` e a integridade das páginas do Cérebro e das filas.
4. Exercitar o teste de restauração em ambiente de homologação antes da entrada em piloto (requisito de continuidade).

---

## 7. Procedimento de Rollback de Versão

Em caso de regressão após atualização de código, prompt ou modelo:

1. **Rollback de modelo/configuração (rápido, sem troca de imagem):**
   - Restaurar `AI_MODEL` e `AI_PROVIDER` para a versão previamente homologada e reiniciar a API.
2. **Rollback de aplicação:**
   - Reverter a tag/imagem do serviço (ou commit Git congelado da release anterior) e reiniciar `api` e `web`.
   - Se a atualização tiver alterado dados no banco de forma incompatível, executar a restauração do backup pré-mudança (Seção 6.2).
3. **Validação pós-rollback:**
   - Confirmar `200 OK` em `/health` e `/ready`.
   - Consultar `/api/v1/bots/eval-report` e `/api/v1/metrics` para assegurar estabilização.
   - Registrar o incidente, a versão restaurada e a causa raiz no registro operacional do piloto.
