# Guia de Implantação em Produção — Cotegov Agents v1.2

**Versão:** 1.2.0
**Escopo:** Implantação institucional segura em modo assistido (somente leitura, citações obrigatórias, revisão humana mandatória e isolamento de segredos no servidor).  
**Documentos relacionados:** [Runbook de operação do piloto](runbook-operacao-piloto.md) · [Checklist de aceite institucional](checklist-aceite-piloto.md) · [Testes E2E e fumaça](testes-e2e.md)

---

## 1. Pré-requisitos do Servidor

| Recurso | Mínimo recomendado (Piloto / 1 unidade) | Recomendado (Produção multi-unidade) |
|---|---|---|
| **Sistema operacional** | Linux (Ubuntu 22.04/24.04 LTS, Debian 12 ou RHEL 9) | Linux LTS com firewall (`ufw`/`nftables`) |
| **CPU / Memória** | 2 vCPUs · 4 GB RAM | 4 vCPUs · 8 GB RAM |
| **Armazenamento** | 40 GB SSD (dados + backups locais) | 100 GB SSD + volume/bucket externo de backup |
| **Runtime** | Docker Engine 24+ e Docker Compose v2 | Docker Engine 24+ e Docker Compose v2 |
| **Rede / Portas** | `80/tcp` e `443/tcp` externas (proxy reverso); `53000`, `8000` e `5432` restritas a `127.0.0.1` | Mesmo isolamento + egress liberado apenas para o provedor de IA/OIDC/PNCP homologados |
| **Banco de dados** | PostgreSQL 16 com extensão `pgvector` (`pgvector/pgvector:pg16`) | PostgreSQL 16 gerenciado ou container dedicado com backup diário |

> **Regra de segurança:** nunca exponha diretamente as portas `8000` (API), `53000`/`3000` (Web) ou `5432`/`55432` (PostgreSQL) na internet. Todo tráfego externo deve passar por proxy reverso com TLS (HTTPS).

---

## 2. Variáveis de Ambiente Obrigatórias (`.env`)

Crie o arquivo `.env` no servidor a partir de `.env.example` e restrinja as permissões imediatamente (`chmod 600 .env`). **Nunca** versione `.env` nem reutilize credenciais de desenvolvimento.

```bash
cp .env.example .env
chmod 600 .env
```

### Tabela de variáveis obrigatórias em produção

| Variável | Obrigatória | Descrição | Exemplo seguro |
|---|---|---|---|
| `ENVIRONMENT` | Sim | Define modo de execução da API | `production` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Sim | Credenciais fortes do PostgreSQL | Gerar senha forte (`openssl rand -base64 24`) |
| `DATABASE_URL` | Sim | Conexão PostgreSQL + pgvector da API | `postgresql://cotegov_prod:<SENHA>@db:5432/cotegov_prod` |
| `CONNECTOR_SECRET_KEY` | Sim | Chave mestra para cifrar segredos de conectores, ferramentas HTTP/MCP e chave de IA em repouso | `openssl rand -base64 32` |
| `AI_PROVIDER` | Sim | Provedor de inferência no backend (`local_rules`, `openrouter`, `openai`, `gemini`, `ollama`) | `openrouter` (ou `local_rules` para operação 100% offline) |
| `AI_API_KEY` | Condicional | Obrigatória se `AI_PROVIDER != local_rules`. Mantida exclusivamente no servidor | `sk-...` |
| `AI_BASE_URL` / `AI_MODEL` | Condicional | Endpoint OpenAI-compatible e identificador explícito do modelo homologado | `https://openrouter.ai/api/v1` · `google/gemini-2.5-flash` |
| `API_PUBLIC_URL` | Sim | URL pública HTTPS da API (usada em callbacks OAuth) | `https://agentes.orgao.gov.br` |
| `WEB_PUBLIC_URL` | Sim | URL pública HTTPS do console web | `https://agentes.orgao.gov.br` |
| `OIDC_PROVIDER_NAME` | Recomendada | Nome exibido no botão de login institucional | `SSO Institucional (Gov.br / Keycloak)` |
| `OIDC_ISSUER_URL` | Sim (produção) | URL do provedor OIDC (Keycloak, Microsoft Entra ID ou Gov.br) | `https://sso.orgao.gov.br/realms/servidores` |
| `OIDC_CLIENT_ID` | Sim (produção) | Client ID registrado no IdP institucional | `cotegov-agents-prod` |
| `OIDC_CLIENT_SECRET` | Sim (produção) | Client Secret registrado no IdP (nunca enviado ao navegador) | `<SEGREDO_DO_IDP>` |
| `OIDC_REDIRECT_URI` | Sim (produção) | Callback exato cadastrado no IdP | `https://agentes.orgao.gov.br/api/auth/oidc/callback` |
| `OIDC_SCOPES` | Opcional | Escopos OIDC solicitados | `openid profile email` |

> **Nota sobre criptografia e PDFs:** a API opera com fallbacks seguros em biblioteca padrão, mas em produção recomenda-se incluir `cryptography` (cifragem Fernet AES-128-CBC + HMAC) e `pypdf` (extração avançada de PDFs comprimidos) na imagem da API quando necessário para o acervo do órgão.

---

## 3. Subida em Produção com Docker Compose

O pacote pronto para produção usa `docker-compose.prod.yml`, sem publicar as portas do banco, API ou Web. O `deploy/Caddyfile` roteia o tráfego e habilita TLS automático do Caddy. Configure `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB` no ambiente usado pelo Compose (por exemplo, em um `.env` protegido); crie `.env.production` com as variáveis da API, incluindo `DATABASE_URL` apontando para `db:5432`, e proteja o arquivo (`chmod 600 .env.production`). Defina `DOMAIN` com o domínio público apontado para o servidor para emissão automática de certificado; `localhost` é apenas o padrão para uso local.

Suba e valide o ambiente:

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
```

Confirme a prontidão pelo proxy:

```bash
curl -fsS "https://${DOMAIN}/health"
curl -fsS "https://${DOMAIN}/ready"
curl -fsSI "https://${DOMAIN}/" | head -n 5
```

---

## 4. Proxy Reverso HTTPS (Nginx ou Caddy)

O Caddy encaminha `/api/v1/*`, `/health` e `/ready` diretamente à API interna; o restante segue ao console Next.js. A API e o Web não publicam portas no host.

### Opção A — Caddy (TLS automático)

O arquivo [`deploy/Caddyfile`](../../deploy/Caddyfile) já configura o proxy para a API e o Web, incluindo streaming SSE sem buffer e cabeçalhos básicos de segurança. Com o domínio público configurado em `DOMAIN`, o Caddy obtém e renova os certificados HTTPS automaticamente.

### Opção B — Nginx (certificado institucional ou Certbot)

```nginx
server {
    listen 80;
    server_name agentes.orgao.gov.br;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name agentes.orgao.gov.br;

    ssl_certificate     /etc/letsencrypt/live/agentes.orgao.gov.br/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/agentes.orgao.gov.br/privkey.pem;
    client_max_body_size 25m;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location /api/v1/connectors/oauth/callback {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:53000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

---

## 5. Backup Diário Automatizado do PostgreSQL (`pg_dump`)

O script [`scripts/backup-postgres.sh`](../../scripts/backup-postgres.sh) grava dumps compactados e checksums SHA-256 em `./backups/`, removendo arquivos após 30 dias por padrão. Execute manualmente:

```bash
chmod 700 scripts/backup-postgres.sh
./scripts/backup-postgres.sh
```

Para alterar a retenção ou agendar diariamente às 02:30 no cron:

```bash
RETENTION_DAYS=60 ./scripts/backup-postgres.sh
30 2 * * * cd /opt/cotegovAgents && ./scripts/backup-postgres.sh >> /var/log/cotegov-backup.log 2>&1
```

> **Teste periódico de restauração:** valide mensalmente a restauração de um dump em ambiente de homologação e exporte também o **Pacote de Auditoria (`.zip` com manifesto SHA-256)** em `/configuracoes` antes de atualizações relevantes.

---

## 6. Monitoramento, Healthchecks e Prometheus

### Endpoints internos de saúde e telemetria

| Endpoint | Uso | Resposta saudável |
|---|---|---|
| `GET http://127.0.0.1:8000/health` | Liveness da API | `200 OK` (`{"status": "ok", "service": "api"}`) |
| `GET http://127.0.0.1:8000/ready` | Readiness da API + PostgreSQL | `200 OK` (`{"status": "ready", "database": "ok"}`) |
| `GET http://127.0.0.1:8000/api/v1/metrics` | Resumo JSON de requisições, latência e erros | `200 OK` |
| `GET http://127.0.0.1:8000/api/v1/metrics/prometheus` | Scrape Prometheus (métricas HTTP e governança) | `200 OK` (`text/plain`) |

### Exemplo de `scrape_config` no Prometheus (rede interna)

```yaml
scrape_configs:
  - job_name: "cotegov-api"
    scrape_interval: 30s
    metrics_path: "/api/v1/metrics/prometheus"
    static_configs:
      - targets: ["127.0.0.1:8000"]
```

Alertas mínimos recomendados:
- `/ready` retornando status diferente de `200` por mais de 1 minuto.
- Taxa de respostas HTTP `5xx` acima de 2% em janela de 5 minutos.
- Falha no cron de backup (`/var/log/cotegov-backup.log`).

---

## 7. Procedimento de Rollback e Contingência

### 7.1. Contenção imediata sem derrubar consultas (Pausa de Emergência da IA)

Caso haja comportamento anômalo do provedor de IA ou incidente de governança:
1. Acesse `/configuracoes` → **IA & Governança** e ative a **Pausa de Emergência da IA** (ou envie `PUT /api/v1/bots/kill-switch` com `{"paused": true, "reason": "..."}` autenticado como administrador).
2. O chat e as rotinas automáticas ficam pausados com registro nominal na Trilha de Auditoria, enquanto o Cérebro (`/cerebro`), as Filas (`/filas`), o Time (`/time`) e a exportação do Pacote de Auditoria continuam acessíveis para operação manual.

### 7.2. Rollback de versão da aplicação

```bash
cd /opt/cotegovAgents
git fetch --tags
git checkout <TAG_ANTERIOR_HOMOLOGADA>
docker compose -f docker-compose.prod.yml up -d --build
curl -fsS "https://${DOMAIN}/ready"
```

### 7.3. Restauração de banco de dados (em caso de corrupção ou erro irreversível)

```bash
# 1. Parar API e Web para evitar escritas concorrentes
docker compose -f docker-compose.prod.yml stop api web

# 2. Validar integridade do backup
sha256sum -c backups/cotegov_<DATA>.sql.gz.sha256

# 3. Restaurar dump
gunzip -c backups/cotegov_<DATA>.sql.gz | \
  docker compose -f docker-compose.prod.yml exec -T db \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

# 4. Religar API e Web e validar prontidão
docker compose -f docker-compose.prod.yml start api web
curl -fsS "https://${DOMAIN}/ready"
```

Para procedimentos detalhados de incidentes LGPD, escalonamento e operação diária, consulte o [Runbook de operação do piloto](runbook-operacao-piloto.md).
