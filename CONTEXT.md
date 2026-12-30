# Contexto do Projeto — CellArena

## Visao geral

Este repositorio contem uma implementacao local, offline e em navegador de uma arena no estilo Agar.io. O jogo nao usa servidor: HTML, CSS e JavaScript criam o mapa, movimentam jogadores e bots, resolvem colisoes e desenham tudo em elementos `<canvas>`.

A entrada principal fica na raiz:

- `index.html`: interface da versao principal.
- `game.js`: logica da versao principal.
- `style.css`: estilos compartilhados da versao principal e da pasta `TESTES`.
- `README.md`: resumo curto das mecanicas.

O projeto possui variantes independentes:

- `TESTES/`: versao principal mais completa para testes, com painel de aprendizado dos bots e modo `Agressivos vs Estrategicos`.
- `AgarBonito/`: prototipo alternativo mais leve, com uma estetica diferente e foco em visualizacao.
- `cell-arena-alliance/`: versao experimental com aliancas, alimentar companheiros e divisao avancada.

As variantes sao paginas estaticas separadas. Elas nao compartilham estado nem classes JavaScript com a versao raiz; cada pasta tem seu proprio `index.html` e `game.js`.

## Como executar

Nao existe processo de build ou gerenciador de pacotes.

1. Abra `index.html` diretamente no navegador; ou
2. Sirva a pasta por um servidor HTTP simples, por exemplo `python -m http.server`, e acesse o endereco mostrado.

Para testar uma variante, abra o respectivo `index.html`, por exemplo `TESTES/index.html` ou `cell-arena-alliance/index.html`.

## Estrutura da versao principal

### Mundo

Na versao principal de `game.js`:

- O mundo tem `8000 x 8000` unidades.
- O mapa tem limites fisicos e uma borda visivel.
- A area disponivel para comida e entidades esta limitada pelas bordas.
- Existem tres tipos principais de objetos:
  - donos, contendo uma ou mais celulas;
  - particulas de comida;
  - particulas ejetadas;
- Ainda existem virus estaticos e virus lancados pela alimentacao.

A versao principal cria inicialmente:

- Ate 150 bots.
- Massa inicial aleatoria dos bots entre 24 e 65.
- Jogador com 36 de massa.
- Uma quantidade dinamica de comida proporcional a area do mundo.
- 3 virus.

### Entidades

Cada dono (`owner`) representa um jogador ou bot e possui:

- `id`;
- `name`;
- `color`;
- `isPlayer`;
- `type`: `player`, `aggressive` ou `strategic`;
- `cells`: lista de suas celulas;
- `bornAt`;
- cooldown de divisao e ejeção;
- alvo atual de movimento;
- estado de ataque;
- dados de aprendizado;
- estado `alive`.

Cada celula possui:

- coordenadas `x` e `y`;
- `mass`;
- `radius`;
- velocidade residual `vx` e `vy`;
- `mergeTimer`, tempo em segundos ate poder se fundir novamente.

O raio deriva da massa:

```text
raio = sqrt(massa) * 4.2
```

Quanto maior a celula, menor a velocidade. A velocidade e calculada por:

```text
velocidade = max(90, 420 / raio^0.36)
```

Durante o movimento, o alvo do jogador e convertido da posicao do mouse em coordenadas do mundo usando a posicao da camera e o zoom.

### Comida

Cada particula de comida possui:

- posicao aleatoria;
- massa entre 1.6 e 3.2;
- raio entre 5 e 8.5;
- cor aleatoria da paleta.

A quantidade alvo e calculada pela area:

```text
comida maxima = floor((WORLD_SIZE^2 / 10000) * 2)
```

Quando uma celula toca uma particula, a massa da particula e somada a celula e a particula e removida. A logica mantem a quantidade de comida no alvo, criando substitutas.

## Controles

Na versao principal:

- `Mouse`: move o alvo das celulas do jogador.
- `Espaco`: divide todas as celulas elegiveis na direcao do mouse.
- `W`: ejeta massa na direcao do mouse.
- `Roda do mouse`: altera o zoom manual.
- `Esc`: abre o menu de pausa; em pausa, `Esc` continua a partida.

Ao voltar ao menu pela pausa, a partida atual e descartada.

O botao de espectador permite assistir sem um jogador. O botao da tela de game over permite entrar em modo espectador apos a morte.

## Modos de jogo

### Normal

- Cria o jogador e 150 bots.
- A partida continua enquanto o jogador estiver vivo.
- Quando um bot morre, ele pode ser substituido por um novo bot no modo normal.
- A tela de fim aparece somente apos todas as celulas do jogador terem sido comidas.

### Sobrevivencia

- Usa o mesmo mundo e as mesmas mecanicas normais.
- O botao inicia diretamente o modo `survival`.
- O tempo de sobrevivencia e usado no resumo final.

### Espectador

- Nao cria um jogador.
- A camera acompanha o maior bot vivo.
- Pode ser iniciado pelo menu ou apos a morte do jogador.
- Nenhum controle de movimentacao pertence ao jogador nesse modo.

## Divisao

Uma divisao normal atende a todas estas regras:

- O dono nao pode estar em cooldown.
- O dono nao pode ultrapassar 16 celulas.
- Uma celula precisa ter pelo menos 38 de massa.
- Somente partes elegiveis sao divididas.
- A massa da celula original vira metade e uma nova celula recebe a outra metade.
- Cada nova parte recebe impulso na direcao do mouse.
- Ambas as partes recebem o mesmo tempo de espera para fusao.

O tempo de fusao:

```text
delay = clamp(10 + massaTotal * 0.035, 10, 45)
```

Assim, o tempo de espera cresce com a massa total do dono, ate 45 segundos.

### Rejuncao

Celulas do mesmo dono podem se fundir depois do `mergeTimer`.

Enquanto o timer ainda esta ativo:

- A separacao minima continua aplicada.
- As celulas nao se fundem.

Depois do timer:

- Celulas proximas recebem atracao entre si.
- Se uma celula entrar no raio interno de outra, as duas sao fundidas.
- A nova celula fica no centro de massa das duas.
- A velocidade combinada e preservada proporcionalmente.

### Decaimento de massa

Um dono com mais de 10000 de massa perde massa gradualmente:

```text
perda = (massaTotal - 100000) * 0.05 * dt
```

A perda e distribuida proporcionalmente entre todas as celulas.

## Eject de massa

Ao pressionar `W`:

- O cooldown precisa estar zerado.
- Apenas celulas com massa maior ou igual a 34 participam.
- Cada celula perde 14 de massa.
- Uma particula de massa recebe 11.9 de massa efetiva.
- A particula e lancada na direcao do mouse.
- A particula possui atrito e perde velocidade ao longo do tempo.

Na versao principal, uma particula ejetada nao pode ser consumida pela propria celula durante 0.25 segundos.

## Colisoes e consumo

### Razao de consumo

Uma celula so pode comer outra quando:

```text
massaComeadora > massaPresa * 1.18
```

O ponto de consumo usa a distancia entre celulas e considera parte do raio da presa.

Ao eliminar uma celula:

- A celula comeadora ganha toda a massa da presa.
- A celula perdida desaparece.
- Se o dono perder todas as celulas, fica marcado como morto.
- A morte do jogador encerra o jogo e abre a tela de resultado.

Celulas do mesmo dono nao se comem.

### Comida

Comida e particulas ejetadas sao absorvidas por proximidade ao raio da celula. Ao consumir particula ejetada:

- A massa da particula soma a massa da celula.
- A particula e removida.

## Virus

Existem inicialmente 3 virus pretos com contorno verde.

Cada virus possui:

- massa fixa de 100;
- raio derivado da massa;
- velocidade opcional;
- contador de alimentacao.

Quando uma celula toca um virus:

- O virus pode explodir a celula em varias partes.
- O numero de partes e limitado por:
  - massa dividida por 38;
  - limite de 10 partes;
  - numero de slots disponiveis ate 16 celulas.
- Nao ocorre explosao quando nao seria possivel criar pelo menos duas partes.
- As novas partes sao distribuidas em direcoes radiais ao redor do virus.
- A celula recebe velocidade de lancamento.
- O virus que provocou a colisao e removido e outro virus surge em posicao aleatoria.

O virus tambem pode ser alimentado com particulas ejetadas:

- Uma particula precisa tocar o virus.
- Cada contato aumenta `feedCount`.
- Depois de 7 alimentacoes, um novo virus e criado na frente da direcao da particula.
- O virus original volta para zero alimentacoes.

## Inteligencia artificial

### Personalidades

Existem duas personalidades principais:

- `aggressive`: prefere recompensas maiores e assume mais risco.
- `strategic`: prefere alvos menores e atua com menor risco.

Cada bot alterna objetivos com base em um timer aleatorio entre aproximadamente 0.18 e 0.35 segundos.

### Avaliacao de alvo

A IA procura celulas inimigas que sejam menores o suficiente para serem comidas. Para cada candidato, ela considera:

- a massa do dono inimigo;
- a distancia entre celulas;
- a diferenca de massa;
- a ameaca de celulas maiores ao redor;
- agressividade aprendida;
- tolerancia ao risco.

Apos avaliar os candidatos, o bot escolhe o alvo com maior pontuacao.

A busca retorna um alvo de presa, mas tambem pode retornar uma rota de fuga. O bot tambem procura comida quando nao encontra uma boa oportunidade de ataque.

### Fugir e perseguir

O bot:

- detecta a maior ameaca mais proxima;
- foge se ela entrar no alcance de 180 unidades; ///
- tenta seguir alimentos que estejam no caminho de fuga;
- persegue o alvo encontrado pela avaliacao;
- pode dividir uma celula quando a divisao parecer suficiente para matar o alvo.

### Aprendizado persistente

Na versao principal e em `TESTES`, o aprendizado dos bots pode ser salvo no `localStorage` do navegador.

Chaves usadas:

- `agar_bot_learning_aggressive`
- `agar_bot_learning_strategic`
- `agar_bot_stats_aggressive`
- `agar_bot_stats_strategic`

Os dados persistem:

- `aggression`;
- `riskTolerance`;
- ataques iniciados;
- ataques bem-sucedidos e fracassados;
- massa ganha e perdida;
- mortes;
- recompensa acumulada.

Uma recompensa positiva aumenta ligeiramente agressividade e tolerancia ao risco. Uma recompensa negativa reduz esses valores. Os valores ficam limitados entre 0.1 e 1.

O painel da versao `TESTES` mostra:

- ataques;
- sucessos;
- falhas;
- ataques pendentes;
- taxa de sucesso;
- massa ganha e perdida;
- mortes;
- recompensa;
- barras de agressividade e tolerancia ao risco.

Ha uma funcao global de depuracao:

```javascript
window.resetAllBotStats()
```

Ela zera as estatisticas persistidas dos dois tipos de bot.

## Camera e visualizacao

### Camera

A camera segue o centro de massa do jogador usando interpolacao suave.

O zoom diminui quando a massa total cresce:

```text
zoom = 1 / sqrt(massa / 38 ^ 0.28)
```

O resultado fica limitado por um intervalo minimo e maximo. A versao principal permite ajuste manual com a roda do mouse.

No modo espectador, a camera acompanha o maior bot vivo. No modo equipe da pasta `TESTES`, a camera usa o mapa inteiro.

### Canvas

O mundo e renderizado no canvas principal:

1. Fundo branco.
2. Transformacao da camera.
3. Grade discreta.
4. Bordas do mundo.
5. Virus.
6. Comida.
7. Particulas ejetadas.
8. Celulas, ordenadas por massa para que maiores aparecam por cima.
9. Nome e contorno das celulas.

O minimapa ocupa um segundo canvas e mostra todas as celulas dentro de uma representacao proporcional de `8000 x 8000`.

O HUD mostra:

- massa atual;
- maior pontuacao;
- tempo;
- top 10;
- estatisticas dos bots na versao `TESTES`;
- minimapa.

## Loop principal

O loop usa `requestAnimationFrame`.

Para cada quadro:

1. Calcula `dt`, limitado a 0.05 segundos.
2. Atualiza tempo decorrido.
3. Atualiza particulas ejetadas e virus.
4. Atualiza donos e movimentos das celulas.
5. Atualiza fusoes entre celulas do mesmo dono.
6. Resolve virus.
7. Resolve comida e particulas ejetadas.
8. Resolve consumo entre donos.
9. Atualiza camera.
10. Atualiza HUD periodicamente.
11. Renderiza o mundo.

## Estados da interface

Estados da partida usados pela versao principal:

- `menu`: tela inicial.
- `playing`: partida ativa.
- `paused`: partida pausada.
- `gameover`: representado pela tela de fim, embora o codigo comente que a atualizacao continua em execucao.

Telas:

- tela inicial;
- HUD;
- game over;
- pausa.

Ao morrer:

- O resumo guarda a maior pontuacao atingida e o tempo decorrido.
- O jogador pode criar uma nova partida.
- O jogador pode sair da rodada e assistir aos bots.

## Pasta `TESTES`

`TESTES/index.html` usa `../style.css` e `TESTES/game.js`.

Essa versao inclui melhorias de depuracao e testes:

- cache em memoria para aprendizado e estatisticas;
- salvamento das estatisticas com debounce;
- salvamento no evento `pagehide`;
- botao para colapsar o painel de estatisticas;
- modo `Agressivos vs Estrategicos`;
- mundo menor de `2000 x 2000` no modo equipe;
- recompensa por sobrevivencia;
- 10 bots no modo equipe, 5 por personalidade;
- bots nao podem comer membros do mesmo tipo nesse modo.
- mortes e criacao de novos bots no modo equipe preservam o tipo do bot eliminado.

O modo equipe usa o mesmo mapa, mas posiciona agressivos e estrategicos em lados opostos. Quando uma equipe elmina o bot adversario, o bot eliminado pode reaparecer como o mesmo tipo.

## Pasta `AgarBonito`

Esta pasta e um prototipo visual separado.

Diferencas principais:

- mundo de `5200 x 5200`;
- alimentacao alvo fixa em 6500 particulas;
- ate 2120 bots;
- 24 nomes e 4 estilos de bot;
- prototipo mais simples de AI;
- sem persistencia persistente local;
- sem painel completo de estatisticas;
- sem modos normal/sobrevivencia/espectador implementados como na versao principal.

A interface usa um tema escuro com:

- barra superior;
- leaderboard;
- minimapa;
- menu inicial;
- tela de morte;
- ajuda via toast;

Controles:

- mouse move todas as partes do jogador;
- `Espaco` divide;
- `W` ejeta;
- `Esc` pausa.

O divisao pode gerar ate 16 celulas por jogador. Os fragmentos podem se unir depois de 15 segundos.

## Pasta `cell-arena-alliance`

Essa pasta contem a mecanica experimental de aliancas.

Configuracoes principais:

- mundo de `8000 x 8000`;
- 150 bots;
- 5500 unidades de comida;
- 3 virus;
- limite de 16 celulas;
- minimum de 38 para divisao;
- massa inicial 36;
- razao de consumo 1.18.

Diferencas dos controles:

- `Espaco`: divisao normal em duas.
- `E`: divisao em linha com quatro partes.
- `S`: divide uma celula ate a quantidade permitida pelo limite de 16.
- `W`: tenta convidar um bot para aliança; se nao houver bot selecionado, ejeta massa.

### Divisao em linha

A celula precisa ter pelo menos `38 * 4 = 152` de massa.

Ela vira quatro partes iguais, posicionadas em linha na direcao do mouse.

### Divisao maxima

Calcula quantas partes cabem no limite de 16:

```text
partes = floor(massa / 38)
```

Depois divide a celula em partes iguais, respeitando:

- slots restantes;
- massa minima;
- limite global de 16 celulas.

### Aliancas

A versao experimental registra um par de donos em uma `alliance`.

Condicoes:

- nenhum dos dois pode estar em outra alianca;
- ambos precisam estar vivos;
- a diferenca de massa total deve ser de no maximo 25%.

O jogador pode apontar o mouse para um bot e usar `W` para convidar. Bots podem formar aliancas dinamicamente entre si.

Fases da alianca:

- `ready`: aguardando um plano de ataque.
- `donating`: um parceiro doa celulas divididas ao atacante.
- `attacking`: o atacante persegue o alvo da alianca.
- `balancing`: os parceiros tentam igualar massa e celulas.

Durante a fase de ataque:

- parceiros nao podem comer um ao outro;
- o parceiro doador divide-se e o atacante recebe massa;
- a alianca identifica uma presa proxima;
- o alvo precisa estar dentro do alcance de ataque dos bots.

Durante o balanceamento:

- o membro mais pesado pode ejetar massa para o membro mais leve;
- a ejetada pode ser absorvida pelo parceiro;
- a massa volta a ficar aproximada entre os membros;
- a alianca volta para `ready` quando ambos ficam com uma celula e massa proxima.

Esta versao descreve explicitamente a mecanica como experimental e sujeito a ajustes.

## Pontuacao e ranking

No modo normal da versao principal:

- Massa exibida e a soma das massas de todas as celulas do jogador.
- Pontuacao exibida e a maior massa alcançada, convertida pela interface.
- Top 10 usa todos os donos vivos, ordenados pela massa total.
- Cada bot no ranking mostra o tempo desde o seu nascimento.
- O jogador aparece destacado no ranking.

Na versao `AgarBonito`, pontuacao e massa maxima podem ser calculadas separadamente na tela de morte.

## Persistencia

A implementacao principal usa apenas `localStorage` para dados dos bots. Nao existe backend, banco de dados nem websocket.

Dados persistidos nao incluem:

- nome atual do jogador;
- cor atual;
- estado da partida;
- posicoes das entidades;
- mapa do mundo.

Somente aprendizado e estatisticas agregadas dos bots permanecem entre sessoes.

## Recomendacoes para alteracoes futuras

Ao modificar o jogo, confirme em qual versao a mudanca deve ocorrer:

- raiz: versao principal;
- `TESTES`: versao para aprendizado, time battle e painel avancado;
- `AgarBonito`: visual alternativo independente;
- `cell-arena-alliance`: sistema experimental de aliancas.

Mudancas no HTML devem manter os ids usados pelo JavaScript correspondente.

Pontos sensiveis ao testar:

- limites de 16 celulas;
- delay de fusao;
- razao de consumo;
- decaimento de massa;
- limites do mundo;
- pausa e reentrada;
- reinicio de bots;
- modo espectador;
- persistencia no `localStorage`;
- viewport, camera e zoom;
- colisao com virus;
- neutralidade da mesma equipe ou alianca.