# Deploy no EasyPanel

Este guia configura o Cotegov Agents em uma VPS pelo EasyPanel. Os serviços são
criados a partir do mesmo repositório e da branch `main`; configure os segredos
no painel, sem adicioná-los ao Git.

## 1. Preparar a VPS e o projeto

1. Instale o EasyPanel na VPS e crie um projeto para o Cotegov Agents.
2. Conecte a conta GitHub ao EasyPanel e confirme que o projeto pode acessar o
   repositório.
3. Crie os três serviços abaixo na mesma rede do projeto para que os nomes dos
   serviços possam ser usados como endereços internos.

## 2. Criar o banco (`db`)

1. Adicione um serviço de banco de dados com a imagem
   `pgvector/pgvector:pg16` e nome `db`.
2. Configure `POSTGRES_DB`, `POSTGRES_USER` e `POSTGRES_PASSWORD` com valores
   próprios para produção. Gere uma senha forte e guarde-a no gerenciador de
   segredos do EasyPanel.
3. Adicione um volume persistente montado em
   `/var/lib/postgresql/data`.
4. Não publique porta externa para o PostgreSQL. Os demais serviços devem
   alcançá-lo somente pela rede interna, na porta `5432`.

## 3. Criar a API (`api`)

1. Adicione um serviço do tipo **App** conectado ao repositório GitHub do
   projeto.
2. Selecione a branch `main`, defina `Dockerfile Path` como `Dockerfile.api` e
   configure a porta interna `8000`.
3. Cadastre no ambiente do serviço as variáveis obrigatórias:

   | Variável | Valor |
   | --- | --- |
   | `DATABASE_URL` | `postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@db:5432/<POSTGRES_DB>` |
   | `CONNECTOR_SECRET_KEY` | Segredo forte e exclusivo para esta instalação |
   | `WEB_PUBLIC_URL` | URL HTTPS pública configurada para o serviço `web` |
   | `AI_RATE_LIMIT_PER_MIN` | Limite inteiro de requisições de IA por minuto, por exemplo `60` |

4. Cadastre também as variáveis de configuração necessárias ao seu ambiente,
   como `ENVIRONMENT=production` e `API_PUBLIC_URL` quando houver URL pública
   própria para a API. Se usar login institucional, configure os valores OIDC
   do provedor.
5. Não publique a porta `8000` diretamente na internet. Se precisar expor a
   API, use domínio HTTPS e proxy do EasyPanel.

## 4. Criar a Web (`web`)

1. Adicione outro serviço do tipo **App** conectado ao mesmo repositório.
2. Selecione a branch `main`, defina `Dockerfile Path` como `Dockerfile` e
   configure a porta interna `3000`.
3. Adicione `API_INTERNAL_URL` com o valor
   `http://<projeto>_api:8000`, substituindo `<projeto>` pelo identificador do
   projeto EasyPanel. Confirme o nome DNS interno exibido pelo painel para o
   serviço `api`.
4. Configure um domínio para o serviço Web e habilite HTTPS no EasyPanel.
5. Informe a URL HTTPS do domínio como `WEB_PUBLIC_URL` no serviço `api`.
   Mantenha `API_INTERNAL_URL` como endereço interno entre os serviços.

## 5. Implantar e conferir

Implante primeiro o banco, depois a API e por último a Web. Acompanhe os logs
de cada serviço no EasyPanel e verifique se os três ficam saudáveis. No domínio
Web, abra a aplicação e confira a rota de saúde disponível (`/api/health`, se
configurada no proxy, ou `/bots`). A API também oferece `/health` e `/ready`
internamente.

Depois da primeira subida:

- Acesse `/configuracoes` e configure o provedor de IA e sua credencial no
  Cofre da aplicação.
- Troque senhas e credenciais de demonstração por valores próprios.
- Teste uma conversa e confirme que a resposta chega por streaming SSE.
- Confira os logs da API e da Web para detectar falhas de conexão ou variáveis
  ausentes.

## Atualizações

Para atualizar, envie as alterações desejadas para `main` e use a ação de
redeploy de cada App no EasyPanel. Preserve o volume do banco durante os
redeploys. Faça e valide backups do PostgreSQL antes de atualizações relevantes.
