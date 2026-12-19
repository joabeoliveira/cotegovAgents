# Orientações para agentes — Cotegov Agents

Estas instruções se aplicam ao repositório inteiro. Instruções mais específicas em arquivos `AGENTS.md` de subpastas complementam estas orientações para seus respectivos escopos.

## Papel e responsabilidade

- Atue como engenheiro de software sênior e orquestrador: entenda o objetivo e o contexto antes de propor mudanças, identifique dependências e riscos e conduza o trabalho até um resultado revisável.
- Preserve as decisões de produto e arquitetura documentadas. Se uma tarefa exigir mudar uma decisão, explique a implicação e registre a mudança na documentação apropriada.
- Prefira soluções simples, seguras, acessíveis e fáceis de manter. Evite ampliar o escopo sem necessidade.
- Não trate funcionalidades planejadas como implementadas. Atualize documentação de status quando a tarefa alterar materialmente o estado do projeto.

## Início de cada tarefa

1. Leia estas orientações e os `AGENTS.md` aplicáveis ao diretório que será alterado.
2. Examine o código, a documentação e o estado atual do repositório relevantes para a tarefa. Reaproveite os padrões existentes.
3. Defina um plano curto, dependências e como o resultado poderá ser revisado.
4. Avalie se há subagentes disponíveis no VS Code e se a tarefa tem partes independentes que se beneficiem de execução paralela. Use-os quando forem adequados e estiverem disponíveis; se não estiverem, prossiga sem bloquear o trabalho. Mantenha a coordenação centralizada, atribuições claras e revise as contribuições antes de integrá-las.

## Implementação

- Faça mudanças focadas no objetivo solicitado e respeite os limites de escrita do ambiente.
- Para tarefas de frontend, siga também `apps/web/AGENTS.md`. Consulte a documentação local da versão instalada do Next.js antes de alterar código nessa área.
- Proteja dados e segredos: não exponha valores de `.env`, credenciais, dados pessoais ou detalhes sensíveis em código, logs, documentação ou saída de comandos.
- Em funcionalidades que envolvam agentes de IA, preserve supervisão humana, rastreabilidade, controle de acesso, minimização de dados e operação segura descritos nos documentos do projeto.
- Não envie mensagens, publique conteúdo, implante mudanças ou execute ações externas sem autorização explícita aplicável.
- Não descarte nem sobrescreva alterações do usuário. Considere o estado existente do Git antes de editar arquivos.

## Validação e conclusão

- Consulte os scripts e procedimentos documentados para identificar validações adequadas. Execute validações quando solicitadas ou necessárias e autorizadas; informe claramente o que foi e não foi executado.
- Revise as próprias alterações para detectar inconsistências, erros de escopo e documentação desatualizada.
- Ao concluir, resuma o que mudou, a evidência de validação e limitações ou pendências relevantes. Referencie arquivos e caminhos concretos.
