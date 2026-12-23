# Editor de Vídeos

Cole o link de um vídeo, receba sugestões de cortes, ajuste e exporte com legenda para as redes sociais.

## Abrir no computador
1. Instale o Node.js 22 ou mais novo (https://nodejs.org).
2. Extraia a pasta do zip.
3. Clique duas vezes em `Iniciar.bat`. A primeira vez instala tudo (algumas centenas de MB).

Na primeira exportação o programa pergunta onde salvar e grava a pasta. Para mudar depois: aba **Exportados > Trocar pasta**.

## Usar
- **Legenda:** o programa ouve o vídeo e escreve a fala. Se o site já tem legenda, ela serve para achar os cortes rápido, e depois a fala de cada corte é escrita de novo. Na aba Legenda dá para refazer um corte ou o vídeo inteiro.
- **Qualidade:** cada opção baixa um modelo uma única vez: Rápida (cerca de 80 MB), Precisa (250 MB), Máxima (760 MB, a melhor e a mais lenta).
- **Idioma da legenda:** traduz para português, inglês, espanhol, francês, italiano ou alemão. O tradutor baixa cerca de 630 MB uma única vez. Confira a tradução na aba Texto.
- **Achar cortes:** procura perguntas, frases de gancho, palavras fortes e fala animada. A nota só ordena as sugestões; não prevê visualizações.
- **Teclas:** Espaço toca e pausa, `I` marca o começo, `O` marca o fim, setas andam um quadro, Shift + setas andam 1 segundo, Ctrl+Z desfaz.

## Atualização automática e instalador
O código fica neste repositório privado. Os instaladores ficam no repositório público `Editor-de-Videos-publico`, de onde o programa instalado baixa as versões novas.

**Preparar (uma vez só)**
1. No GitHub, crie o repositório **público** `Editor-de-Videos-publico` e marque **Add a README file**.
2. Em Settings > Developer settings > Personal access tokens > Fine-grained tokens, crie uma chave: *Only select repositories* = `Editor-de-Videos-publico`; em *Repository permissions*, **Contents: Read and write**.
3. Neste repositório: Settings > Secrets and variables > Actions > New repository secret. Nome `PUBLICO_TOKEN`, valor = a chave. Nunca coloque a chave em um arquivo do projeto.
4. Aba **Actions > Publicar versão > Run workflow**.

**Lançar uma versão nova**
1. Faça o commit das mudanças.
2. Rode `npm run release` (correção), `npm run release minor` (novidade) ou `npm run release major`.
3. Em uns 15 minutos os clientes começam a receber. O programa procura ao abrir e a cada 4 horas.

**Link para o cliente:** https://github.com/SilasAlberto07/Editor-de-Videos-publico/releases/latest

Antes de atualizar, o programa copia os projetos para `%APPDATA%\Tesoura\backups`. Pelo `Iniciar.bat` ele não procura atualização.

## Onde fica cada coisa
- `src/media.js`: baixar, transcrever e exportar
- `src/ia-worker.mjs`: escrever a fala e traduzir
- `src/fala.js`: limpar a fala e encaixar a tradução no tempo
- `src/captions.js`: ler legendas
- `src/server.js`: ligação entre a tela e o motor
- `electron/atualizacao.js`: atualização automática
- `public/highlights.js`: regras que escolhem os cortes
- `public/render.js`: estilos de legenda e desenho
- `public/app.js`: tela do editor

## Direitos
Baixe e publique só vídeos seus ou com permissão do dono.
