# Guia de Implantação em Produção — Cotegov Agents v1.0

**Versão:** 1.0.0  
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

O arquivo `docker-compose.yml` da raiz é configurado para desenvolvimento local (com bind mounts e `next dev` / `uvicorn --reload`). Em produção, utilize um arquivo de override `docker-compose.prod.yml` sem bind mounts, com carregamento explícito de `.env`, `restart: unless-stopped` e comando de produção:

```yaml
# docker-compose.prod.yml
services:
  db:
    restart: unless-stopped

  api:
    restart: unless-stopped
    env_file:
      - .env
    environment:
      ENVIRONMENT: production
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}
    command:
      - uvicorn
      - cotegov_api.main:app
      - --host
      - 0.0.0.0
      - --port
      - "8000"
      - --workers
      - "2"
      - --proxy-headers
    volumes: []

  web:
    restart: unless-stopped
    env_file:
      - .env
    environment:
      COTEGOV_API_URL: http://api:8000
      NODE_ENV: production
      NEXT_TELEMETRY_DISABLED: "1"
    command:
      - sh
      - -c
      - "npm run build --workspace web && npm run start --workspace web -- --hostname 0.0.0.0 --port 3000"
    volumes: []
```

Suba e valide o ambiente:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

Confirme a prontidão local antes de liberar o proxy reverso:

```bash
curl -fsS http://127.0.0.1:8000/health
curl -fsS http://127.0.0.1:8000/ready
curl -fsSI http://127.0.0.1:53000/ | head -n 5
```

---

## 4. Proxy Reverso HTTPS (Nginx ou Caddy)

Todo o tráfego de usuários entra pelo console Next.js (`127.0.0.1:53000`), que já encapsula as chamadas internas à API via rotas `/api/*` sem expor segredos no navegador. Exponha `/api/v1/connectors/oauth/callback` apenas se utilizar conectores OAuth 2.0 externos.

### Opção A — Caddy (TLS automático via Let's Encrypt)

```caddyfile
agentes.orgao.gov.br {
    encode zstd gzip

    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
    }

    handle /api/v1/connectors/oauth/callback* {
        reverse_proxy 127.0.0.1:8000
    }

    handle {
        reverse_proxy 127.0.0.1:53000
    }
}
```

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

Agende backup lógico diário compactado com retenção mínima de 30 dias e cópia fora do servidor (storage institucional).

### Script `/usr/local/bin/backup-cotegov.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/cotegovAgents"
BACKUP_DIR="/var/backups/cotegov"
RETENTION_DAYS=30
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"

mkdir -p "$BACKUP_DIR"
set -a
source "$APP_DIR/.env"
set +a

OUT_FILE="$BACKUP_DIR/cotegov_${TIMESTAMP}.sql.gz"

docker compose -f "$APP_DIR/docker-compose.yml" -f "$APP_DIR/docker-compose.prod.yml" \
  exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl \
  | gzip -9 > "$OUT_FILE"

sha256sum "$OUT_FILE" > "${OUT_FILE}.sha256"
find "$BACKUP_DIR" -type f -name "cotegov_*.sql.gz*" -mtime +"$RETENTION_DAYS" -delete
```

Permissão e agendamento no `cron` (diariamente às 02:30):

```bash
chmod 700 /usr/local/bin/backup-cotegov.sh
echo "30 2 * * * root /usr/local/bin/backup-cotegov.sh >> /var/log/cotegov-backup.log 2>&1" | sudo tee /etc/cron.d/cotegov-backup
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
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
curl -fsS http://127.0.0.1:8000/ready
```

### 7.3. Restauração de banco de dados (em caso de corrupção ou erro irreversível)

```bash
# 1. Parar API e Web para evitar escritas concorrentes
docker compose -f docker-compose.yml -f docker-compose.prod.yml stop api web

# 2. Validar integridade do backup
sha256sum -c /var/backups/cotegov/cotegov_<DATA>.sql.gz.sha256

# 3. Restaurar dump
gunzip -c /var/backups/cotegov/cotegov_<DATA>.sql.gz | \
  docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T db \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

# 4. Religar API e Web e validar prontidão
docker compose -f docker-compose.yml -f docker-compose.prod.yml start api web
curl -fsS http://127.0.0.1:8000/ready
```

Para procedimentos detalhados de incidentes LGPD, escalonamento e operação diária, consulte o [Runbook de operação do piloto](runbook-operacao-piloto.md).
