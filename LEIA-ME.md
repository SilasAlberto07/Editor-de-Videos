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

## Gerar o instalador .exe
Suba a pasta para o GitHub, abra **Actions > Gerar instalador > Run workflow** e baixe o resultado. Ou rode `npm run dist` no Windows.

## Onde fica cada coisa
- `src/media.js`: baixar, transcrever e exportar
- `src/ia-worker.mjs`: escrever a fala e traduzir
- `src/fala.js`: limpar a fala e encaixar a tradução no tempo
- `src/captions.js`: ler legendas
- `src/server.js`: ligação entre a tela e o motor
- `public/highlights.js`: regras que escolhem os cortes
- `public/render.js`: estilos de legenda e desenho
- `public/app.js`: tela do editor

## Direitos
Baixe e publique só vídeos seus ou com permissão do dono.
