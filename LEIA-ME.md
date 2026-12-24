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
- **Mandar para as redes:** aba Exportados. O botão copia o texto da postagem, abre a página de envio e a pasta com o vídeo selecionado. O Kwai publica pelo celular.
- **Tela dividida:** aba Quadro > Preenchimento. Divide a tela com outro vídeo (do computador ou de um link), que fica guardado numa lista para usar em todos os cortes e recomeça sozinho se for curto. Também dá para dividir com o mesmo vídeo, para mostrar duas pessoas da mesma imagem.
- **Teclas:** Espaço toca e pausa, `I` marca o começo, `O` marca o fim, setas andam um quadro, Shift + setas andam 1 segundo, Ctrl+Z desfaz.

## Atualização automática e instalador
O programa instalado procura versões novas nas **Releases** deste repositório. Para isso funcionar, o repositório precisa estar **público**. Não precisa de chave nem de token.

**Lançar uma versão nova**
1. Faça o commit das mudanças.
2. Rode `npm run release` (correção), `npm run release minor` (novidade) ou `npm run release major`.
3. Em uns 15 minutos os clientes começam a receber. O programa procura ao abrir e a cada 4 horas.

**Link para o cliente:** https://github.com/SilasAlberto07/Editor-de-Videos/releases/latest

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
Baixe e publique só vídeos seus ou com permissão do dono. Na aba Exportados, cada vídeo mostra se tem direitos autorais, pela licença que o site informa. O programa não reconhece músicas nem trechos de terceiros dentro do vídeo.
