# CONTEXT.md --- Inteligência Artificial adaptativa para Agar.io

> Documento de contexto e especificação para o GitHub Copilot
> implementar a IA dos bots no jogo existente.
>
> **Stack obrigatória:** HTML, CSS e JavaScript puro (Vanilla JS).\
> **Não utilizar:** TypeScript, React, Next.js, Phaser, bibliotecas de
> IA ou frameworks externos.\
> **Execução:** navegador, com física e simulação no cliente.\
> **Persistência:** `localStorage`.

------------------------------------------------------------------------

## 1. Objetivo

Implementar uma inteligência artificial para bots de um jogo inspirado
em Agar.io. Os bots devem apresentar comportamentos variados e
convincentes, tomando decisões com base no estado do mundo, na própria
massa, nas ameaças, nas presas, nos alimentos, nos vírus e nas
características individuais.

A solução inicial deve ser uma **Adaptive Utility AI**, combinando:

1.  Percepção do ambiente.
2.  Avaliação de ameaças e oportunidades.
3.  Seleção de objetivos por pontuação (Utility AI).
4.  Execução de comportamentos.
5.  Memória de curto prazo.
6.  Aprendizado por recompensas.
7.  Persistência do aprendizado no navegador.

Não implementar uma rede neural real nesta etapa. A arquitetura deve,
porém, manter o aprendizado desacoplado para permitir futuramente
experimentar Q-learning ou uma rede neural pequena.

### Resultado esperado

Os bots não devem agir como se conhecessem o futuro ou como se tivessem
acesso a informações que um jogador não teria. Devem:

-   perseguir alvos que sejam realmente comestíveis;
-   prever parcialmente o movimento de alvos observados;
-   desistir de perseguições inviáveis;
-   fugir de ameaças relevantes;
-   procurar alimentos quando não houver uma oportunidade melhor;
-   evitar oscilações constantes de objetivo;
-   usar divisão e ejeção somente quando as regras e a situação
    justificarem;
-   apresentar diferenças individuais;
-   adaptar gradualmente seu comportamento com a experiência;
-   manter o aprendizado entre sessões por meio do `localStorage`.

------------------------------------------------------------------------

## 2. Regras obrigatórias de integração com o projeto existente

Antes de criar ou alterar código:

1.  Inspecionar a estrutura atual do projeto.
2.  Identificar o loop principal do jogo, a atualização da física e o
    sistema de renderização.
3.  Localizar as estruturas reais de jogador, célula, alimento, vírus e
    mundo.
4.  Localizar as funções reais de movimentação, divisão e ejeção.
5.  Reutilizar essas funções. Não criar uma segunda implementação de
    física.
6.  Não presumir nomes de propriedades ou métodos. Adaptar os módulos
    aos nomes existentes.
7.  Não quebrar o comportamento dos jogadores humanos.
8.  Não alterar regras de massa, colisão, absorção, divisão ou
    velocidade sem necessidade e sem documentar.
9.  Manter a IA independente da renderização.
10. Evitar dependências externas. Utilizar JavaScript moderno compatível
    com os navegadores suportados pelo jogo.

Se o projeto já possuir módulos ou convenções, seguir os padrões
existentes em vez de impor uma estrutura incompatível.

### Interface entre IA e jogo

A IA deve decidir **o que fazer e em qual direção**, enquanto o motor
existente continua responsável por aplicar a física.

Criar uma camada adaptadora (adapter) com operações equivalentes a:

``` js
const physicsAdapter = {
  move(botId, direction) {
    // Chamar a função REAL já existente no jogo.
  },

  split(botId) {
    // Chamar a função REAL de divisão.
  },

  eject(botId) {
    // Chamar a função REAL de ejeção.
  }
};
```

O exemplo é ilustrativo. Não criar esses métodos no motor se já houver
equivalentes.

A IA deve retornar comandos e não modificar diretamente posições,
velocidades ou massas das células.

------------------------------------------------------------------------

## 3. Arquitetura sugerida

Organizar a implementação em módulos ES (arquivos `.js`), se o projeto
já utilizar `type="module"`. Caso contrário, seguir o sistema de
carregamento atual.

Estrutura sugerida:

``` text
js/
└── ai/
    ├── core/
    │   ├── bot-brain.js
    │   ├── bot-controller.js
    │   ├── bot-factory.js
    │   └── bot-scheduler.js
    │
    ├── perception/
    │   ├── world-perception.js
    │   ├── threat-detector.js
    │   ├── prey-detector.js
    │   └── food-detector.js
    │
    ├── decision/
    │   ├── decision-engine.js
    │   ├── utility-evaluator.js
    │   └── action-selector.js
    │
    ├── behaviors/
    │   ├── flee-behavior.js
    │   ├── chase-behavior.js
    │   ├── food-behavior.js
    │   ├── explore-behavior.js
    │   ├── split-behavior.js
    │   └── eject-behavior.js
    │
    ├── personality/
    │   ├── personality-profiles.js
    │   └── personality-manager.js
    │
    ├── learning/
    │   ├── reward-system.js
    │   ├── learning-engine.js
    │   ├── learning-storage.js
    │   └── learning-statistics.js
    │
    └── utils/
        ├── vector2.js
        ├── prediction.js
        └── random.js
```

Essa estrutura é uma referência, não uma exigência de criar todos os
arquivos sem necessidade. Evitar arquivos minúsculos que só repassem
chamadas sem acrescentar responsabilidade.

### Responsabilidades

  Módulo                  Responsabilidade
  ----------------------- ------------------------------------------------
  `world-perception`      Criar uma visão consistente do mundo para a IA
  `threat-detector`       Encontrar e pontuar ameaças
  `prey-detector`         Encontrar presas potencialmente comestíveis
  `food-detector`         Avaliar alimentos e agrupamentos
  `decision-engine`       Calcular e selecionar o objetivo principal
  `behaviors`             Produzir direção e ações complementares
  `personality-manager`   Criar e adaptar atributos individuais
  `learning-engine`       Processar experiências e recompensas
  `learning-storage`      Validar, carregar e salvar dados
  `bot-controller`        Integrar decisões ao motor existente
  `bot-scheduler`         Controlar a frequência de decisões

------------------------------------------------------------------------

## 4. Modelo de dados

Adaptar os campos aos objetos existentes. Não duplicar entidades do jogo
se já houver estruturas equivalentes.

### Vetor

``` js
{
  x: Number,
  y: Number
}
```

### Informações mínimas de uma célula observada

``` js
{
  id: String,
  ownerId: String,
  position: { x: Number, y: Number },
  velocity: { x: Number, y: Number },
  mass: Number,
  radius: Number
}
```

A velocidade pode ser estimada a partir de posições observadas caso o
motor não a exponha. Nesse caso, armazenar posição e timestamp
anteriores e limitar valores absurdos de velocidade.

### Visão do mundo

A percepção deve receber um snapshot com:

``` js
{
  cells: [],
  foods: [],
  viruses: [],
  width: Number,
  height: Number,
  timestamp: Number
}
```

O snapshot deve ser criado uma vez por ciclo de percepção e
compartilhado entre os bots, sempre que possível. Evitar que cada bot
faça cópias completas de todas as entidades.

### Agente de bot

Cada bot deve manter:

-   identificador;
-   referência à célula ou às células que controla;
-   personalidade individual;
-   memória de curto prazo;
-   objetivo atual;
-   timestamp da última decisão;
-   estatísticas individuais da partida;
-   estado vivo/morto.

Se o jogo permite que um jogador controle várias células após dividir, a
IA deve considerar a massa e a posição agregadas das células
pertencentes ao mesmo bot. Não assumir que cada célula é um jogador
independente.

------------------------------------------------------------------------

## 5. Personalidades adaptativas

Existem dois perfis iniciais:

-   `aggressive`: tende a buscar recompensas maiores e aceitar mais
    risco.
-   `strategic`: prioriza oportunidades seguras, crescimento e
    sobrevivência.

Cada instância de bot deve receber uma personalidade própria, com
pequenas variações aleatórias dentro de limites definidos. Bots do mesmo
perfil não devem ter valores exatamente iguais.

Atributos recomendados, todos normalizados entre `0.1` e `1`:

  Atributo          Significado
  ----------------- ---------------------------------------------------
  `aggression`      Tendência a perseguir e iniciar ataques
  `riskTolerance`   Quanto risco aceita
  `patience`        Persistência antes de trocar de objetivo
  `curiosity`       Tendência a explorar novas regiões
  `precision`       Preferência por ações com maior chance de sucesso
  `impulsivity`     Tendência a agir rapidamente, com menos avaliação

Valores iniciais sugeridos:

``` js
export const PERSONALITY_PROFILES = {
  aggressive: {
    type: "aggressive",
    aggression: 0.80,
    riskTolerance: 0.80,
    patience: 0.30,
    curiosity: 0.70,
    precision: 0.65,
    impulsivity: 0.75
  },

  strategic: {
    type: "strategic",
    aggression: 0.35,
    riskTolerance: 0.25,
    patience: 0.85,
    curiosity: 0.55,
    precision: 0.90,
    impulsivity: 0.20
  }
};
```

Os valores devem ser copiados para cada bot. Nunca compartilhar o mesmo
objeto mutável de personalidade entre agentes.

### Adaptação

A personalidade deve evoluir lentamente, com recompensas normalizadas e
atualizações pequenas.

Exemplo conceitual:

``` js
newValue = clamp(
  oldValue + learningRate * normalizedReward * attributeFactor,
  0.1,
  1
);
```

Não atualizar todos os atributos na mesma direção para todo evento. Por
exemplo:

-   sucesso de ataque pode aumentar levemente a confiança em ataques;
-   fracassos repetidos podem reduzir a agressividade ou aumentar a
    cautela;
-   sobreviver a uma fuga pode reforçar a escolha de fugir em situações
    semelhantes;
-   morrer após uma divisão arriscada pode reduzir a disposição para
    dividir em condições parecidas.

Não interpretar uma morte isolada como prova de que toda ação agressiva
é ruim. O aprendizado deve ser gradual e considerar o contexto da ação.

------------------------------------------------------------------------

## 6. Percepção e avaliação do ambiente

### 6.1 Ameaças

Uma célula inimiga é uma ameaça potencial quando sua massa e as regras
reais de absorção permitem que ela coma alguma célula do bot.

Avaliar:

-   diferença de massa;
-   distância entre bordas das células, não apenas entre centros;
-   velocidade relativa e aproximação;
-   possibilidade de divisão do inimigo;
-   tempo estimado para alcançar o bot;
-   outras ameaças próximas;
-   rotas de fuga;
-   vírus e limites do mapa.

Não utilizar somente uma distância fixa de 180 unidades. Esse valor pode
ser mantido como referência mínima configurável, mas a ameaça deve
depender da escala do jogo, do raio e da velocidade.

Calcular a direção de fuga como uma combinação ponderada de vetores que
apontam para longe das ameaças. Normalizar o resultado e tratar o caso
de vetor nulo.

### 6.2 Presas

Um candidato só pode ser considerado presa se as regras reais de massa e
absorção permitirem comê-lo.

Avaliar:

-   relação de massa;
-   raio e distância entre bordas;
-   distância prevista;
-   velocidade do alvo;
-   tempo estimado de interceptação;
-   risco de terceiros;
-   possibilidade de dividir;
-   recompensa esperada.

Não usar um limite fixo de `70%` da massa como regra universal. O filtro
deve chamar ou reproduzir de forma consistente a regra real de absorção
do jogo.

### 6.3 Previsão

Prever a posição do alvo usando velocidade estimada:

``` js
function predictPosition(position, velocity, time) {
  return {
    x: position.x + velocity.x * time,
    y: position.y + velocity.y * time
  };
}
```

Limitar o horizonte de previsão. Quanto mais distante no futuro, maior a
incerteza. A previsão deve respeitar os limites do mapa e não deve ser
tratada como certeza.

### 6.4 Alimentos

Não escolher apenas o alimento mais próximo. Avaliar a relação entre
recompensa, distância e risco do caminho.

Considerar agrupamentos de alimentos quando for barato calculá-los. Uma
região com vários alimentos pode ser mais interessante do que um
alimento isolado.

### 6.5 Vírus e bordas

A percepção deve incluir vírus e bordas do mapa. A decisão de
aproximar-se ou afastar-se de vírus depende da massa, quantidade de
células, regras de divisão e contexto do jogo.

------------------------------------------------------------------------

## 7. Sistema de decisão --- Utility AI

A cada decisão, calcular pontuações entre `0` e `1` para objetivos como:

-   `flee`;
-   `chase`;
-   `eat`;
-   `explore`.

As pontuações devem combinar informações do ambiente com os atributos da
personalidade.

Exemplo conceitual:

``` js
chaseScore =
  preyOpportunity *
  aggressionFactor *
  (1 - dangerPenalty);

fleeScore =
  threatSeverity *
  riskResponse;

eatScore =
  foodOpportunity *
  safetyFactor;

exploreScore =
  curiosity *
  (1 - dangerSeverity);
```

A fórmula final deve ser calibrada por testes. Não assumir que esses
pesos são valores universais.

### Prioridade de segurança

Se uma ameaça representa perigo imediato e verificável, a fuga deve
prevalecer. A personalidade agressiva pode aceitar mais riscos em
situações não críticas, mas não deve ignorar uma ameaça inevitável só
porque possui agressividade alta.

### Persistência de objetivo

O bot deve manter o objetivo atual enquanto ele continuar válido e não
surgir uma alternativa significativamente melhor.

Implementar histerese:

-   guardar ação e alvo atuais;
-   reavaliar a validade do alvo;
-   trocar somente quando o alvo ficar inválido, houver perigo relevante
    ou a nova pontuação superar a atual por uma margem configurável;
-   cancelar perseguições que ultrapassem um tempo ou distância máxima;
-   evitar alternância de direção entre alimentos e presas.

------------------------------------------------------------------------

## 8. Comportamentos e comandos

### Fugir

-   calcular direção oposta às ameaças;
-   ponderar cada ameaça pela proximidade e gravidade;
-   considerar bordas e obstáculos;
-   não fugir de inimigos que não representam ameaça real;
-   procurar alimentos que estejam próximos de uma rota segura, sem
    desviar para uma região perigosa.

### Perseguir

-   mirar uma posição prevista, não somente a posição atual;
-   avaliar se o alvo continua comível;
-   abandonar a perseguição se a chance de sucesso ficar baixa;
-   evitar perseguir através de ameaças ou regiões sem saída.

### Comer

-   procurar alimento com boa relação entre massa e distância;
-   considerar segurança do caminho;
-   evitar mudar de alimento a cada atualização.

### Explorar

-   escolher regiões com espaço livre e potencial de alimentos;
-   evitar repetir indefinidamente a mesma rota;
-   usar memória de regiões visitadas recentemente.

### Dividir

A divisão é uma ação complementar, não um objetivo que deve competir
cegamente com fugir, perseguir e comer.

Antes de dividir, verificar:

1.  se o alvo é comível após a divisão;
2.  se o alcance real da divisão permite alcançar o alvo;
3.  se a massa resultante atende às regras do jogo;
4.  se há ameaça próxima;
5.  se o bot ficará vulnerável após dividir;
6.  se há limite de células e cooldown aplicável.

A decisão deve usar as regras reais do motor. Não usar apenas
`distance < radius * 5` como garantia de captura.

### Ejetar massa

Só ejetar quando houver uma razão estratégica válida e quando a mecânica
real permitir. Considerar custo de massa, cooldown e efeito esperado.
Não executar ejeção continuamente.

### Movimentação natural

Adicionar pequenas variações de direção e tempo de reação, sem
prejudicar a capacidade de controle.

-   suavizar mudanças de direção;
-   limitar aceleração ou variação por frame conforme a física
    existente;
-   aplicar ruído pequeno e controlado;
-   reduzir ruído durante fuga ou interceptação crítica;
-   não fazer o bot tremer ou trocar de alvo sem motivo.

------------------------------------------------------------------------

## 9. Agendamento e desempenho

A física e a renderização continuam no loop normal do jogo. A tomada de
decisão não precisa acontecer a cada frame.

Valores iniciais sugeridos:

  -----------------------------------------------------------------------
  Processo                                                     Frequência
  ------------------------------ ----------------------------------------
  Física/renderização              Conforme o loop existente, por exemplo
                                                                   60 FPS

  Percepção                          Aproximadamente 10 vezes por segundo

  Decisão estratégica                 Intervalo aleatório de 180 a 350 ms

  Atualização de aprendizado               Quando um evento relevante for
                                                               confirmado

  Persistência                         Em lote, por exemplo a cada 10--20
                                             segundos e ao fim da partida
  -----------------------------------------------------------------------

Usar `deltaTime` em milissegundos. Não criar um `setInterval` por bot.
Preferir um scheduler central que atualize os bots em momentos
escalonados.

O movimento deve continuar sendo aplicado pelo motor entre as decisões,
usando o último comando válido, caso seja compatível com a arquitetura
atual.

Otimizações:

-   compartilhar snapshot do mundo;
-   evitar ordenar arrays inteiros sem necessidade;
-   filtrar candidatos por raio antes de cálculos mais caros;
-   limitar o número de alvos avaliados;
-   escalonar decisões entre bots;
-   não gravar `localStorage` a cada frame;
-   considerar spatial grid/quadtree somente se o número de entidades
    justificar.

------------------------------------------------------------------------

## 10. Aprendizado por recompensas

Implementar um sistema de eventos confirmados pelo jogo. A IA não deve
presumir que um ataque foi bem-sucedido só porque o bot escolheu
perseguir ou dividir.

Eventos sugeridos:

  Evento                  Recompensa inicial
  --------------------- --------------------
  `enemy_eaten`                        +1.00
  `food_eaten`                         +0.02
  `successful_escape`                  +0.15
  `survival`                           +0.05
  `attack_failed`                      -0.10
  `mass_lost`                          -0.15
  `death`                              -1.00

Esses valores são normalizados e devem ser ajustados em testes. Evitar
recompensar sobrevivência em todos os frames, pois isso pode dominar as
demais recompensas.

### Registro de tentativa de ataque

Quando o bot iniciar um ataque, criar um registro:

``` js
{
  id: "unique-attempt-id",
  targetId: "target-id",
  startedAt: performance.now(),
  initialMass: 0,
  action: "chase",
  status: "pending"
}
```

Encerrar a tentativa quando ocorrer um resultado observável:

-   alvo comido: sucesso;
-   alvo escapou ou ficou inviável após timeout: falha/cancelamento,
    conforme a causa;
-   bot morreu: registrar morte separadamente;
-   alvo deixou de existir por outro motivo: não atribuir
    automaticamente sucesso ao bot.

Manter `pendingAttacks` coerente. Não contar a mesma recompensa duas
vezes.

### Experiência

Preparar uma estrutura desacoplada para armazenar:

``` js
{
  stateFeatures: {},
  action: "chase",
  reward: 0,
  nextStateFeatures: {},
  timestamp: Date.now()
}
```

Nesta primeira versão, não é obrigatório armazenar histórico ilimitado.
Limitar o histórico e evitar crescimento infinito do `localStorage`.

------------------------------------------------------------------------

## 11. Persistência no localStorage

Preservar estas chaves existentes:

``` text
agar_bot_learning_aggressive
agar_bot_learning_strategic
agar_bot_stats_aggressive
agar_bot_stats_strategic
```

### Dados de aprendizado

Salvar os atributos médios/compartilhados da personalidade:

``` js
{
  version: 1,
  type: "aggressive",
  aggression: 0.82,
  riskTolerance: 0.76,
  patience: 0.35,
  curiosity: 0.68,
  precision: 0.70,
  impulsivity: 0.72,
  updatedAt: Date.now()
}
```

### Estatísticas

``` js
{
  version: 1,
  attacks: 0,
  successes: 0,
  failures: 0,
  pendingAttacks: 0,
  massGained: 0,
  massLost: 0,
  deaths: 0,
  totalReward: 0
}
```

### Requisitos de persistência

-   verificar `typeof window !== "undefined"` antes de acessar APIs do
    navegador;
-   envolver `JSON.parse` e `JSON.stringify` em tratamento de erros;
-   validar tipos, números finitos e limites;
-   tratar dados antigos ou corrompidos;
-   utilizar versionamento de schema;
-   não sobrescrever dados válidos com valores inválidos;
-   agrupar gravações;
-   tratar exceções de `localStorage.setItem`, inclusive quota e
    bloqueio;
-   não salvar referências circulares ou objetos completos do mundo;
-   fornecer uma função global de depuração:

``` js
window.resetAllBotStats = function () {
  // Limpar somente as quatro chaves da IA.
  // Não limpar todo o localStorage do jogo.
};
```

O aprendizado individual de cada bot deve permanecer na memória durante
a partida. Ao consolidar os resultados, atualizar os parâmetros
compartilhados do arquétipo com uma média ponderada ou atualização
incremental. Evitar que o último bot salvo apague o aprendizado dos
demais.

------------------------------------------------------------------------

## 12. Painel de debug

Criar ou integrar um painel de testes, preferencialmente habilitado por
uma flag de desenvolvimento.

Exibir por personalidade:

-   ataques iniciados;
-   sucessos;
-   falhas;
-   ataques pendentes;
-   taxa de sucesso;
-   massa ganha;
-   massa perdida;
-   mortes;
-   recompensa acumulada;
-   agressividade;
-   tolerância ao risco;
-   paciência;
-   curiosidade;
-   precisão;
-   impulsividade.

Por bot, se possível, exibir:

-   ação atual;
-   alvo atual;
-   pontuação da ação escolhida;
-   ameaça mais relevante;
-   distância até o alvo;
-   motivo da última troca de objetivo.

Adicionar opção para visualizar linhas de direção, alvo e rota de fuga
no canvas, sem misturar debug com a lógica de decisão.

------------------------------------------------------------------------

## 13. Testes e critérios de aceitação

A implementação só deve ser considerada concluída depois de verificar:

### Percepção

-   [ ] O bot identifica inimigos maiores de acordo com a regra real de
    absorção.
-   [ ] O bot não considera aliados como presas.
-   [ ] O bot prevê movimento sem gerar posições absurdas.
-   [ ] O bot considera distância entre bordas e não somente centros.
-   [ ] O bot identifica alimentos e ameaças próximas.

### Decisão

-   [ ] O bot foge de ameaças imediatas.
-   [ ] O bot não foge desnecessariamente de qualquer célula maior
    distante.
-   [ ] O bot persegue somente alvos comíveis.
-   [ ] O bot abandona perseguições inviáveis.
-   [ ] O bot mantém objetivos estáveis.
-   [ ] O bot procura alimentos quando não há oportunidade melhor.
-   [ ] Bots aggressive e strategic apresentam diferenças observáveis.

### Ações

-   [ ] A divisão respeita as regras reais do motor.
-   [ ] A ejeção respeita custos e cooldowns.
-   [ ] A IA não altera diretamente a física.
-   [ ] A movimentação não apresenta oscilação excessiva.

### Aprendizado

-   [ ] Sucesso e falha são registrados uma única vez.
-   [ ] Recompensas atualizam os atributos gradualmente.
-   [ ] Os atributos permanecem entre `0.1` e `1`.
-   [ ] Os dados persistem após recarregar a página.
-   [ ] Dados inválidos não quebram a partida.
-   [ ] Um bot não sobrescreve indevidamente o aprendizado dos outros.
-   [ ] `window.resetAllBotStats()` limpa somente os dados da IA.

### Desempenho

-   [ ] A decisão não roda a cada frame sem necessidade.
-   [ ] O snapshot do mundo é compartilhado.
-   [ ] Não existem timers individuais desnecessários.
-   [ ] O número de bots não causa travamentos perceptíveis.
-   [ ] O jogo continua funcionando quando o painel de debug está
    desativado.

------------------------------------------------------------------------

## 14. Ordem de implementação

Implementar em etapas pequenas. Não tentar criar tudo de uma vez.

### Etapa 1 --- Integração e percepção

1.  Inspecionar o projeto.
2.  Mapear as entidades e regras reais.
3.  Criar os adaptadores.
4.  Implementar vetores, snapshot e detectores.
5.  Testar detecção sem alterar o comportamento dos bots.

### Etapa 2 --- Decisão e comportamentos

1.  Implementar Utility AI.
2.  Implementar fuga.
3.  Implementar perseguição e previsão.
4.  Implementar busca de alimentos.
5.  Implementar persistência de objetivo.
6.  Integrar movimentação ao motor.

### Etapa 3 --- Personalidade

1.  Criar perfis iniciais.
2.  Criar variações individuais.
3.  Integrar personalidade às pontuações.
4.  Verificar diferenças entre os perfis.

### Etapa 4 --- Ações avançadas

1.  Implementar avaliação de divisão.
2.  Implementar ejeção estratégica.
3.  Considerar vírus e bordas.
4.  Adicionar navegação e suavização.

### Etapa 5 --- Aprendizado e persistência

1.  Implementar eventos de recompensa.
2.  Implementar rastreamento de ataques.
3.  Implementar adaptação dos atributos.
4.  Implementar consolidação entre bots.
5.  Implementar persistência e validação.
6.  Implementar reset e estatísticas.

### Etapa 6 --- Testes e calibração

1.  Executar partidas automatizadas.
2.  Comparar perfis.
3.  Medir sobrevivência, crescimento e sucesso de ataques.
4.  Ajustar pesos e limiares.
5.  Corrigir comportamentos repetitivos.
6.  Verificar desempenho com diferentes quantidades de bots.

------------------------------------------------------------------------

## 15. Instruções finais para o GitHub Copilot

Atue como engenheiro de software sênior especializado em JavaScript,
game AI e simulação em tempo real.

Ao implementar esta especificação:

1.  **Use exclusivamente JavaScript puro**, HTML e CSS. Não introduza
    TypeScript.
2.  Primeiro analise o código existente e apresente um breve mapa dos
    pontos de integração.
3.  Reutilize as entidades, regras e métodos reais do projeto.
4.  Não invente propriedades ou métodos do motor.
5.  Implemente uma etapa por vez, mantendo o jogo executável.
6.  Prefira módulos pequenos com responsabilidades claras.
7.  Use JSDoc para documentar parâmetros e retornos importantes.
8.  Não misture renderização, física, percepção, decisão e aprendizado.
9.  Não faça o bot trapacear: decisões devem usar apenas informações
    disponíveis no snapshot do mundo.
10. Não use recompensas presumidas; use eventos confirmados pelo jogo.
11. Não implemente uma rede neural nesta primeira versão.
12. Não remova nem renomeie as chaves de `localStorage` existentes.
13. Não substitua sistemas existentes sem justificar a necessidade.
14. Adicione tratamento de erros e validação dos dados persistidos.
15. Ao terminar cada etapa, informe arquivos criados/alterados,
    integração realizada e testes executados.

**Primeira tarefa:** inspecione o projeto e identifique os arquivos
responsáveis pelo loop do jogo, física, entidades, bots, divisão, ejeção
e persistência atual. Antes de escrever a implementação, apresente o
plano de integração com os nomes reais encontrados no repositório.
Depois implemente a Etapa 1, sem avançar para as etapas seguintes até
verificar que a integração funciona.
