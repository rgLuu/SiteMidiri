# Changelog - Midiri SMP

Todas as mudanças notáveis do site do Midiri SMP serão registradas neste arquivo.

## [v0.13.9] - 2026-12-13 - Configuração de Tickets e Layout Admin
- **Configuração de abertura exclusiva por categoria de ticket:** cada categoria agora possui seus próprios campos opcionais de mensagem de abertura (texto fora da embed, título, descrição, rodapé e cor) com **pré-visualização em tempo real no estilo do Discord**.
- **Remoção de campos duplicados:** removidos os campos globais de mensagem de abertura na parte inferior da configuração de tickets; o bot agora lê exclusivamente a opção/categoria escolhida, omitindo a embed quando todos os campos da embed estão vazios.
- **Largura total e responsividade no `/admin`:** liberada a largura máxima nas rotas administrativas com espaçamento lateral confortável, tabelas com rolagem horizontal interna no mobile e correção de `stacking context`/`z-index` + portal para o botão fixo **Substituir no Discord** permanecer sempre acima do rodapé.

## [v0.13.8] - 2026-12-13 - top horas
- Nova aba **Top Horas** no painel administrativo exibindo o ranking semanal de horas jogadas por profissão reutilizando exatamente os mesmos cálculos e base de dados do comando `/profhorasjog` do **MidiriBOT**.
- Endpoints protegidos por autenticação de administrador (`GET /api/admin/bot/playtime/professions` e `POST /api/admin/bot/playtime/professions/refresh`) com sincronização automática e atualização sob demanda.
- Filtro por profissão (select + atalhos rápidos), alternador entre **Ranking (Tabela)** e **Agrupado por profissão**, busca por nick/personagem, seletor de semanas (BRT) e botão **Atualizar dados**.

## [v0.13.7] - 2026-12-13 - Aba de Embeds e Webhooks
- **Modo foco ao editar embed salvo:** oculta os outros embeds e controles da listagem, exibe botão **Voltar** no topo e permite criar e salvar um novo webhook diretamente pela página de edição do embed.
- **Botões e ação fixa:** mantidos **Salvar rascunho**, **Salvar** e **Substituir no Discord** fixo no canto inferior direito da viewport (`position: fixed`), com confirmação antes de sobrescrever a mensagem publicada.
- **Cadastro de vários webhooks em lote:** suporte a adicionar várias linhas sequenciais ou colar uma lista rápida para salvar múltiplos webhooks de uma só vez.
- **Suporte a tópicos (threads e fóruns):** campo opcional de `thread_id` e seletor de tópicos ativos no site, enviando `?thread_id=ID_DO_TOPICO` e `wait=true` na API do Discord, além de suporte completo a threads no **MidiriBOT**.

## [v0.13.6] - 2026-12-13 - Sistema de Tickets
- Confirmação inline sem emojis ao fechar tickets abertos ou excluir tickets fechados (apenas uma confirmação aberta por vez, cancelando automaticamente ao trocar de aba).
- Configuração de cargos com acesso movida para dentro de cada opção/categoria de ticket, exibida em lista de 1 coluna com campo de busca por nome.
- Removidos todos os textos de tickets da aba **Textos do Bot** e centralizados exclusivamente na aba **Tickets** (`Configurar Mensagem e Opções`).
- Campos da embed do painel e da mensagem de abertura agora podem ser salvos vazios (omitindo a embed no Discord quando todos os campos estão vazios) e adicionado campo opcional para texto fora da embed.

## [v0.13.5] - 2026-12-13 - Layout de admin e módulos
- Removida a barra superior antiga do `/admin` e o card **Segurança da Sessão**; foto de perfil movida para o canto direito do `<header>` com link **Voltar** abaixo e dropdown de perfil com **Sair**.
- Removido o contêiner ao redor dos botões de seleção de módulos do bot, mantendo todos visíveis com destaque sólido no módulo ativo e conteúdo/título centralizados na página.

## [v0.13.4] - 2026-12-10
- Caixas, cards e painéis do site e do `/admin` padronizados com cantos retos levemente arredondados (`4px`), assim como os botões.
- Chat do servidor e widget do Discord agora preenchem a altura da tela no desktop, com o botão **Jogue aqui!** fixo ao final.

## [v0.13.3] - 2026-12-10
- Removidas as caixas arredondadas dos botões de tema claro/escuro e **Links relacionados** (mantendo apenas o ícone e o texto) e retirado o botão de ocultar interface para visualizar o plano de fundo.
- Reduzida a altura do rodapé (`site-footer`) para acompanhar o tamanho dos ícones sociais.
- Padronizados os botões do painel lateral (**Links relacionados**, fechar e **Admin**) e demais botões do site para cantos retos levemente arredondados (`4px`).
- Removidos brilhos/sombras neon dos botões roxos em todo o site, mantendo efeito de hover limpo.

## [v0.13.2] - 2026-12-10
- Adicionadas dicas de formatação Markdown e menções do Discord abaixo dos campos de mensagem do painel e da mensagem inicial de cada opção de ticket em `/admin`.

## [v0.13.1] - 2026-12-10
- Adicionado switch rápido no topo da aba **Tickets** e switch individual em cada opção para pausar/reativar temporariamente qualquer tipo de ticket (ex.: *Lore*) com atualização automática do painel no Discord e reflexo na pré-visualização.
- Clareza nos rótulos do módulo **Textos do Bot** (`Ativo no bot (Personalizado)` e `Texto original de fábrica (usado ao clicar em Restaurar padrão)`).

## [v0.13] - 2026-12-10
- Novo módulo completo de **Tickets** no painel `/admin` (`TicketsManager`): configure a mensagem de abertura (Dropdown ou Botões), cargos da equipe, categorias do Discord por opção com pré-visualização ao vivo, acompanhe os tickets **Abertos** ordenados pelos inativos há mais tempo, e gerencie **Fechados (Canal Ativo)** (com **Reabrir** e **Excluir Canal**) e **Excluídos (Histórico)**.
- Novo módulo dinâmico **Textos do Bot** (`BotTextsManager`) sincronizado automaticamente com o catálogo do **MidiriBOT**, permitindo editar textos de comandos e eventos, restaurar padrões e detectar quando o bot atualiza textos padrão.
- Novo campo **Canal Anti-Contas Hackeadas (Louis)** em **Canais e Parâmetros**, sincronizado em tempo real com `/louischannel configurar` no Discord.
- Sincronização de categorias e cargos do Discord e adição do módulo **Tickets** à lista de ativação/desativação em ordem alfabética.

## [v0.12.2] - 2026-12-09
- Mensagens de erro e status na tela administrativa ajustadas para não expor detalhes internos ou nomes de variáveis de ambiente.

## [v0.12.1] - 2026-12-09
- Lista de administradores autorizados movida exclusivamente para a variável de ambiente `ADMIN_ALLOWED_EMAILS` (`.env` / Render), removendo e-mails fixos do código-fonte e bloqueando acessos por padrão caso a variável não esteja configurada (*fail-closed*).
- Sessão administrativa passa a registrar o e-mail verificado individual de cada administrador autorizado, mantendo auditoria precisa nas alterações do bot.

## [v0.12] - 2026-12-09
- Nova pré-visualização ao vivo estilo Discord na aba de criar/editar **Webhooks Salvos** no Gerador de Embeds.
- Ajuste no seletor pesquisável de canais (`ChannelSearchSelect`): IDs ocultos na lista de opções, exibidos apenas quando um canal está selecionado, com quebra de linha automática para textos longos.
- Reorganização do painel `/admin` com barra de botões centralizados no topo para alternar entre cada módulo (**Módulos do Bot**, **Canais e Parâmetros**, **Embeds e Webhooks**, **Perguntas do Quiz** e **Jogadores Punidos**).
- Novo módulo **Perguntas do Quiz** no painel administrativo (`QuizManager`) para consultar, filtrar, adicionar, editar e excluir perguntas do `quiz_questions.json` diretamente no **MidiriBOT**.

## [v0.11] - 2026-12-09
- Busca digitável de canais de texto no painel `/admin` (`ChannelSearchSelect`) com suporte ampliado para até **500 canais** do servidor (busca por nome, categoria ou ID).
- Novo gerenciador de **Webhooks Salvos** no painel `/admin` (sincronizado com o **MidiriBOT**): crie, edite e exclua webhooks reutilizáveis e carregue seus dados direto no **Gerador de Embeds** sem alterar o webhook salvo.
- Pré-visualização ao vivo estilo Discord ao lado do editor de **Mensagem de Boas-vindas**, junto do botão **Enviar teste no Discord** para testar o embed direto no canal configurado.
- Dicas acessíveis de formatação e menções do Discord exibidas logo abaixo de todas as áreas de edição de texto no painel `/admin`.
- Ordenação alfabética dos módulos de ativar/desativar do bot no painel administrativo.
- Animação breve de abertura na página inicial (`/`): fundo desfocado com a logo do livro, transição para a logo com o nome e entrada suave no site (com clique/`Esc` para pular).
- Ajustes visuais no site: removidas as caixas roxa/verde da aba **Servidor** (mantendo apenas texto colorido) e simplificado o rodapé (removido o crédito e deixados apenas os ícones brancos das redes sociais).

## [v0.10] - 2026-12-09
- Ajuste de UX nos blocos de **Canais e Parâmetros** em `/admin`: o seletor de canal e os campos só abrem/focam ao clicar diretamente na caixa de seleção/input, e não mais no card inteiro.
- Novo **Gerador de Embeds** completo no painel `/admin` com pré-visualização ao vivo estilo Discord, suporte a envio pelo **MidiriBOT** ou via **Webhook** (automático no canal ou URL personalizada) e lista de embeds salvos para edição rápida.
- Substituição segura de embeds já publicados: modal de confirmação avisando que a mensagem antiga será apagada no Discord antes do envio do novo embed editado.

## [v0.9] - 2026-12-08
- Nova seção **Jogadores Punidos** no painel `/admin` exibindo **Punições Ativas** (banimentos permanentes, temporários e mutes com tempo restante) e **Histórico** em tempo real via SSE.
- Filtros rápidos (**Todos**, **Banidos**, **Mutados**) e busca por nome, `@usuário`, ID ou motivo na lista de punições.
- Recepção e validação do bloco `punishments` em `POST /api/bot/config/sync` (sincronizado automaticamente com o **MidiriBOT**).

## [v0.8] - 2026-12-08
- Exibição dos canais atualmente ativos (`Ativo agora: #canal / ID`) nas opções de Canal de Entrada de Novos Players (Boas-vindas), Canal do Quiz e Canal de Logs / Anúncios de Moderação em `/admin`.
- Novo editor completo do **Texto de Boas-vindas** no painel administrativo (com contador de caracteres e botão para restaurar o texto padrão).
- Atualização das regras de pontos do bot no painel: removido o teto por hora e adicionado o ajuste da **Janela Anti-Spam Imediato (s)**.

## [v0.7] - 2026-12-08
- Integração bidirecional em tempo real entre o painel `/admin` e o **MidiriBOT** via REST (`POST /api/bot/config/sync`) e SSE (`GET /api/bot/config/stream` e `GET /api/admin/bot/stream`).
- Novos controles administrativos em `/admin` para ativar/desativar módulos do bot (Pontos e Call, Boas-vindas, Quiz, Música, Diversão, Playtime e Moderação) com aplicação instantânea.
- Edição de canais do Discord (com seletor automático `#canal`) e parâmetros de pontos, cooldown e quiz diretamente pelo painel web.
- Remoção do módulo legado de Top de Mensagens (`botStats.js`).

## [v0.6] - 2026-12-07
- Autenticação administrativa via **Google OAuth2** (Authorization Code + PKCE + proteção CSRF `state`) com sessão assinada em cookie `HttpOnly`.
- Restrição estrita de login e permissões administrativas apenas para a conta autorizada (validada no callback, na sessão e em todas as rotas `/api/admin/*`).
- Botão **Admin** adicionado na barra lateral **Links relacionados**.
- Nova tela de recepção administrativa em `/admin` preparada para futura integração com o **MidiriBOT**.

## [v0.5.2] - 2026-11-30
- Painel **Top de Mensagens** ocultado temporariamente via flag (`MOSTRAR_TOP_MENSAGENS`), mantendo o backend ativo.
- Removido o botão **Wiki** da barra lateral **Links relacionados**.
- Ocultadas as mensagens de conquistas/progressos (advancements) no chat do jogo.

## [v0.5.1] - 2026-11-30
- Correção no alinhamento do header para impedir que os botões saiam da barra em diferentes telas e resoluções.
- Ajuste no botão de ocultar menus para manter o blur suave e a proporção original (`cover`) do mapa de fundo.

## [v0.5] - 2026-11-30
- Rota protegida `POST /api/bot/sync` e `GET /api/bot/stats` com atualização em tempo real via SSE para sincronizar o ranking de **Top de Mensagens** do bot em Python.
- Novo painel **Top de Mensagens** no site com pódio, cores de cargo, avatares e expansão de lista.
- Botão no header para ocultar todos os menus e visualizar o mapa de Midiri em tela cheia (`Esc` ou botão flutuante para restaurar).
- Ajustes de responsividade para telas Ultrawide/4K, desktop, notebooks, tablets e celulares.

## [v0.4] - 2026-11-28
- Filtro no chat para exibir apenas mensagens do chat `[Geral]` vindas do jogo (removendo a tag `[Geral]` na exibição).
- Mensagens locais (sem prefixo ou `[Local]`), `[Wisp]`/`[Whisp]`/`[Whisper]` e avisos de essência de itens dropados sendo reabsorvida agora são ignorados.

## [v0.3] - 2026-11-28
- Remoção dos avatares/cabeças dos jogadores e de todos os emojis das mensagens do chat (deixando o chat limpo apenas com horário e texto).

## [v0.2] - 2026-11-28
- Novo ícone personalizado da aba do navegador (`favicon.png`).
- Rota `/api/health` e sistema de keep-alive automático a cada 14 minutos para manter o serviço ativo no Render.
- Horário das mensagens no chat em formato compacto `HH:MM` (sem segundos), com fonte reduzida e sem repetição para mensagens enviadas no mesmo minuto.

## [v0.1] - Versão inicial (2026-11-28)
- Integração do chat em tempo real via **MC2Discord** (Discord Gateway + fallback REST) com suporte a cores de nicks, prefixos e mensagens formatadas.
- Filtro automático de comandos `!` do Discord e respostas do bot.
- Visualizador de status do servidor (**Online/Offline**) e contagem de jogadores integrado ao cabeçalho do chat.
- Layout moderno em preto, branco e cinza com realces em roxo, tema escuro/claro (Lua/Sol), logo centralizada e mapa de Midiri transparente ao fundo.
- Barra lateral abrível na direita (**Links relacionados**) e rodapé com redes sociais do Midiri.
