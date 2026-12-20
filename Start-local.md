# Iniciar o Cotegov Agents no ambiente local

## Início rápido (dia a dia — 1 clique ou 1 comando)

Depois de ligar o computador, você **não precisa abrir 3 terminais**. Escolha uma das opções na raiz do projeto:

- **1 duplo clique:** abra [iniciar-local.bat](iniciar-local.bat) pelo Explorer do Windows.
- **1 comando no terminal:**

```powershell
npm run dev
```

O script [dev.ps1](dev.ps1) faz tudo automaticamente:
1. Cria `.env`, `.venv` e `node_modules` automaticamente se ainda não existirem.
2. Verifica se o **Docker Desktop** está aberto — se estiver, sobe o PostgreSQL (`db`) em segundo plano; se estiver fechado, **não trava** e inicia em modo rápido com fallback em memória.
3. Sobe a **API FastAPI** (`http://localhost:8000/docs`) e o **Frontend Next.js** (`http://localhost:3000`) juntos e abre o navegador automaticamente.

### Como encerrar
- Pressione `Ctrl+C` na janela do `dev.ps1`, **ou** dê duplo clique em [parar-local.bat](parar-local.bat), **ou** rode:

```powershell
npm run dev:stop
```

### Opções úteis do `dev.ps1`
- `.\dev.ps1 -NoBrowser` — inicia sem abrir aba no navegador.
- `.\dev.ps1 -NoDb` — pula a checagem do Docker (arranque ainda mais rápido).
- `.\dev.ps1 -Stop -StopDb` — encerra API, Web e também o container do PostgreSQL.
- Logs locais ficam salvos em `.local\dev-logs\` (ignorados pelo Git).

---

## Outros modos (referência)

O projeto também pode ser iniciado manualmente em dois modos:

- **Docker Compose completo:** web (`53000`), API (`8000`) e PostgreSQL (`55432`) rodam em containers.
- **Desenvolvimento híbrido manual:** PostgreSQL em container; web (`3000`) e API (`8000`) em terminais separados.

## Pré-requisitos

### Para Docker Compose

- Git, para clonar/atualizar o repositório.
- Docker Desktop instalado e aberto, com o mecanismo Docker iniciado e modo de containers Linux habilitado. No Windows, o backend WSL 2 é uma opção comum do Docker Desktop.
- Portas locais disponíveis: `53000` (web), `8000` (API) e `55432` (PostgreSQL).

Não é necessário instalar Node.js nem Python no Windows para usar o modo totalmente containerizado.

### Para desenvolvimento híbrido

Além do Docker Desktop (usado para o PostgreSQL):

- Node.js 22 e npm, para o frontend (o Dockerfile da web usa Node 22).
- Python 3.11 ou superior, para a API.
- Portas locais disponíveis: `53000` (web), `8000` (API) e `55432` (PostgreSQL).

## Primeira vez: modo recomendado com Docker Compose

Abra o PowerShell na pasta raiz do repositório (`E:\apps\cotegovAgents`, por exemplo). Se ainda não clonou:

```powershell
git clone <URL-DO-REPOSITORIO>
Set-Location cotegovAgents
```

Confirme que o Docker Desktop está aberto e que o comando abaixo responde:

```powershell
docker info
```

Crie a configuração local ignorada pelo Git e construa/inicie os serviços:

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Na primeira execução, o Docker baixa as imagens base e instala as dependências da aplicação; isso pode levar alguns minutos. Mantenha esse terminal aberto enquanto usa a aplicação. A web só inicia depois que a API estiver pronta, e a API espera o banco passar na verificação de saúde.

Quando os serviços estiverem prontos, acesse:

- Aplicação web: <http://localhost:53000>
- Swagger/OpenAPI da API: <http://localhost:8000/docs>
- Saúde da API: <http://localhost:8000/health>
- Prontidão da API e conexão com o PostgreSQL: <http://localhost:8000/ready>

O Compose cria o volume `postgres_data` para manter os dados do PostgreSQL entre reinicializações. A configuração `.env.example` contém credenciais exclusivamente locais; não as reutilize em ambiente compartilhado ou produção.

## Próximas vezes: modo Docker Compose

1. Abra o Docker Desktop e espere o mecanismo ficar ativo.
2. No PowerShell, vá até a pasta do repositório.
3. Inicie os serviços:

```powershell
docker compose up
```

O `--build` não é necessário a cada inicialização. Use-o quando mudar um Dockerfile, dependências ou quando quiser reconstruir as imagens:

```powershell
docker compose up --build
```

Para parar, pressione `Ctrl+C` no terminal e depois execute:

```powershell
docker compose down
```

`down` remove os containers e a rede, mas mantém o volume do PostgreSQL. Para voltar a trabalhar, basta executar `docker compose up` novamente.

## Desenvolvimento híbrido (web/API fora do Docker)

Use este modo quando quiser executar e depurar o código diretamente no Windows. O Docker Desktop continua necessário para o PostgreSQL.

### Primeira vez

Na raiz do repositório, crie a configuração local (se ainda não existir) e instale as dependências JavaScript:

```powershell
Copy-Item .env.example .env
npm install
```

Inicie apenas o PostgreSQL em um terminal e mantenha esse terminal aberto:

```powershell
docker compose up db
```

Em outro terminal PowerShell, inicie o frontend:

```powershell
npm run dev:web
```

Em um terceiro terminal, crie o ambiente Python, instale a API e inicie o servidor:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e "apps/api[dev]"
python -m uvicorn cotegov_api.main:app --app-dir apps/api/src --reload --port 8000
```

Se a política do PowerShell bloquear a ativação do ambiente virtual, execute a API sem ativá-lo:

```powershell
.\.venv\Scripts\python.exe -m pip install -e "apps/api[dev]"
.\.venv\Scripts\python.exe -m uvicorn cotegov_api.main:app --app-dir apps/api/src --reload --port 8000
```

O frontend usa `http://localhost:8000` como endereço padrão da API no modo local. Confira os mesmos endereços da seção anterior.

### Próximas vezes

Com o Docker Desktop ativo, abra três terminais na raiz do projeto:

```powershell
# Terminal 1: PostgreSQL
docker compose up db
```

```powershell
# Terminal 2: frontend
npm run dev:web
```

```powershell
# Terminal 3: API
.\.venv\Scripts\Activate.ps1
python -m uvicorn cotegov_api.main:app --app-dir apps/api/src --reload --port 8000
```

Não é necessário repetir `npm install` ou a instalação `pip` em toda inicialização. Repita a instalação se as dependências do projeto mudarem.

## Portas e configuração

| Serviço | Endereço local | Configuração |
|---|---|---|
| Web | `http://localhost:53000` | `WEB_PORT` em `.env` (padrão `53000`) |
| API | `http://localhost:8000` | Porta `8000` definida no Compose/comando local |
| PostgreSQL | `localhost:55432` | `POSTGRES_PORT` em `.env` (padrão `55432`) |

Se uma porta estiver ocupada, encerre o processo que a utiliza ou ajuste as variáveis aplicáveis em `.env`. Após alterar a porta do PostgreSQL, mantenha a porta externa coerente com `DATABASE_URL` ao rodar a API no Windows. No Compose, a API usa o nome de serviço `db` e a porta interna `5432` automaticamente.

## Comandos úteis

Ver estado e logs dos serviços:

```powershell
docker compose ps
docker compose logs -f
docker compose logs -f api
```

Reiniciar os serviços sem apagar o banco:

```powershell
docker compose restart
```

Apagar também o volume do PostgreSQL (remove os dados locais permanentemente):

```powershell
docker compose down -v
```

Use `down -v` somente se quiser descartar os dados de desenvolvimento. O projeto ainda não possui migrações, schema de negócio ou rotina de carga de dados; o PostgreSQL serve como infraestrutura inicial e verificação de conexão.

## Problemas comuns

- **`docker info` não conecta ao daemon:** abra o Docker Desktop e espere o mecanismo iniciar; confirme o modo de containers Linux.
- **Porta já em uso:** verifique se já existe outra instância do projeto ou serviço local nas portas `53000`, `8000` ou `55432`. Encerre a instância anterior ou altere a porta configurável em `.env`.
- **Web/API indisponível logo após iniciar:** aguarde alguns segundos e consulte `docker compose ps` e `docker compose logs -f`; a API aguarda o banco e a web aguarda a API.
- **Código ou dependências alterados:** reinicie o serviço; para mudanças de dependências ou Dockerfiles, rode `docker compose up --build`.
- **Banco não inicia no modo híbrido:** confira se o serviço `db` está saudável em `docker compose ps` e se a `DATABASE_URL` da API aponta para `localhost:55432`.

## Encerrar o modo híbrido

Use `Ctrl+C` no terminal da web, no terminal da API e no terminal do banco. O `.venv`, as dependências npm e o volume do PostgreSQL podem ser reutilizados na próxima sessão. Para remover somente os containers do banco, com o terminal da API e da web já encerrados:

```powershell
docker compose down
```

## Referências

- [README](README.md)
- [Docker Compose](docker-compose.yml)
- [Exemplo de configuração local](.env.example)
