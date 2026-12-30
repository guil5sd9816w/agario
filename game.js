(() => {
  "use strict";

  // ==================== CONFIGURAÇÕES ====================
  const WORLD_SIZE = 8000;
  const FOOD_COUNT = 5500;
  const FOOD_PER_AREA = 2; // Comidas por 10.000 unidades²
  const FOOD_AREA_SIZE = 10000;
  const BOT_COUNT = 150;
  const INITIAL_MASS = 36;
  const MAX_CELLS_PER_OWNER = 16;
  const MIN_SPLIT_MASS = 38;
  const MIN_EJECT_MASS = 34;
  const EJECT_MASS_COST = 14;
  const EAT_MASS_RATIO = 1.18; // Diferença mínima de massa para devorar
  const SPLIT_COOLDOWN = 0.0; // Segundos entre divisões
  const EJECT_COOLDOWN = 0.0; // Segundos entre ejeções
  const BOT_RESPAWN_MODE = "no-respawn";
  const VIRUS_COUNT = 3;
  const VIRUS_MASS = 100;
  const VIRUS_FEED_LIMIT = 7;
  const VIRUS_MAX_SPLIT = 10;
  const DECAY_START_MASS = 100000;
  const DECAY_RATE = 0.05;

  const PALETTE = [
    "#ef4444",
    "#f97316",
    "#f59e0b",
    "#84cc16",
    "#10b981",
    "#06b6d4",
    "#3b82f6",
    "#6366f1",
    "#8b5cf6",
    "#d946ef",
    "#ec4899",
    "#14b8a6",
  ];

  const BOT_NAMES = [
    "Alpha",
    "Nova",
    "Orbit",
    "Pulse",
    "Vortex",
    "Pixel",
    "Titan",
    "Echo",
    "Comet",
    "Zenith",
    "Drifter",
    "Nebula",
    "Apex",
    "Prism",
    "Quark",
    "Cipher",
    "Flash",
    "Spark",
    "Atlas",
    "Bolt",
    "Krypton",
    "Sonic",
    "Lyra",
    "Orion",
    "Vector",
    "Aegis",
    "Helios",
    "Frost",
    "Blitz",
    "Rift",
  ];

  const BOT_TYPES = ["aggressive", "strategic"];

  // ==================== ELEMENTOS DOM ====================
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const minimap = document.getElementById("minimap");
  const mctx = minimap.getContext("2d");

  const startScreen = document.getElementById("startScreen");
  const gameOverScreen = document.getElementById("gameOverScreen");
  const hud = document.getElementById("hud");

  const pauseScreen = document.getElementById("pauseScreen");

  const continueBtn = document.getElementById("continueBtn");
  const exitSpectatorBtn = document.getElementById("exitSpectatorBtn");
  const mainMenuBtn = document.getElementById("mainMenuBtn");

  const playerNameInput = document.getElementById("playerName");
  const colorPicker = document.getElementById("colorPicker");
  const playBtn = document.getElementById("playBtn");
  const restartBtn = document.getElementById("restartBtn");
  const spectatorBtn = document.getElementById("spectatorBtn");

  const massDisplay = document.getElementById("massDisplay");
  const scoreDisplay = document.getElementById("scoreDisplay");
  const timeDisplay = document.getElementById("timeDisplay");
  const leaderboardList = document.getElementById("leaderboardList");
  const finalScoreEl = document.getElementById("finalScore");
  const finalTimeEl = document.getElementById("finalTime");

  // ==================== ESTADO GLOBAL ====================
  let selectedColor = PALETTE[6];
  let gameState = "menu"; // 'menu' | 'playing' | 'gameover'
  let selectedGameMode = "normal";
  let lastFrameTime = 0;
  let elapsedTime = 0;
  let bestScore = 0;
  let uiTimer = 0;
  let nextOwnerId = 1;

  const camera = {
    x: WORLD_SIZE / 2,
    y: WORLD_SIZE / 2,
    zoom: 1,
    targetZoom: 1,
    userZoom: 1,
  };

  const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

  let owners = []; // Jogador + Bots
  let food = []; // Partículas fixas de alimentação
  let ejectedPellets = []; // Partículas ejetadas com W
  let viruses = [];

  // ==================== UTILITÁRIOS ====================
  function massToRadius(mass) {
    return Math.sqrt(mass) * 4.2;
  }

  function radiusToSpeed(radius) {
    // Quanto maior a célula, menor a velocidade
    return Math.max(90, 420 / Math.pow(radius, 0.36));
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function formatTime(seconds) {
    const total = Math.floor(seconds);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  // Tempo de espera para junção proporcional à massa total do dono
  function calculateMergeDelay(totalMass) {
    // Base de 10s + crescimento proporcional à massa (limitado a 45s)
    return clamp(10 + totalMass * 0.035, 10, 45);
  }

  function getOwnerTotalMass(owner) {
    let sum = 0;
    for (let i = 0; i < owner.cells.length; i++) sum += owner.cells[i].mass;
    return sum;
  }
  function applyMassDecay(owner, dt) {
    const totalMass = getOwnerTotalMass(owner);

    // Não perder massa abaixo do limite
    if (totalMass <= DECAY_START_MASS) return;

    // Calcular perda proporcional ao excesso de massa
    const massLoss = (totalMass - DECAY_START_MASS) * DECAY_RATE * dt;

    // Distribuir a perda proporcionalmente entre as células
    for (let i = 0; i < owner.cells.length; i++) {
      const cell = owner.cells[i];

      const cellLoss = massLoss * (cell.mass / totalMass);

      cell.mass -= cellLoss;
      cell.radius = massToRadius(cell.mass);
    }
  }

  function getOwnerCenter(owner) {
    let totalMass = 0;
    let x = 0;
    let y = 0;
    for (let i = 0; i < owner.cells.length; i++) {
      const c = owner.cells[i];
      totalMass += c.mass;
      x += c.x * c.mass;
      y += c.y * c.mass;
    }
    if (totalMass === 0)
      return { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2, totalMass: 0 };
    return { x: x / totalMass, y: y / totalMass, totalMass };
  }

  // ==================== CRIAÇÃO DE ENTIDADES ====================
  function createCell(x, y, mass, vx = 0, vy = 0, mergeTimer = 0) {
    return {
      x,
      y,
      mass,
      radius: massToRadius(mass),
      vx,
      vy,
      mergeTimer, // Tempo restante até esta célula poder se unir a outra do mesmo dono
    };
  }

  function loadBotLearning(type) {
    try {
      const saved = localStorage.getItem(`agar_bot_learning_${type}`);

      return saved ? JSON.parse(saved) : null;
    } catch (error) {
      console.warn("Erro ao carregar aprendizado:", error);
      return null;
    }
  }

  function saveBotLearning(type, learning) {
    try {
      localStorage.setItem(
        `agar_bot_learning_${type}`,
        JSON.stringify({
          aggression: learning.aggression,
          riskTolerance: learning.riskTolerance,
        }),
      );
    } catch (error) {
      console.warn("Erro ao salvar aprendizado:", error);
    }
  }

  function loadBotStats(type) {
    const defaultStats = {
      attacks: 0,
      successfulAttacks: 0,
      failedAttacks: 0,
      massGained: 0,
      massLost: 0,
      deaths: 0,
      reward: 0,
    };

    try {
      const saved = localStorage.getItem(`agar_bot_stats_${type}`);

      if (saved) {
        return {
          ...defaultStats,
          ...JSON.parse(saved),
        };
      }

      // Recuperar estatísticas já salvas na versão anterior
      const oldData = loadBotLearning(type);

      if (oldData) {
        const recoveredStats = {
          ...defaultStats,
          attacks: oldData.attacks ?? 0,
          successfulAttacks: oldData.successfulAttacks ?? 0,
          failedAttacks: oldData.failedAttacks ?? 0,
          massGained: oldData.massGained ?? 0,
          massLost: oldData.massLost ?? 0,
          deaths: oldData.deaths ?? 0,
          reward: oldData.reward ?? 0,
        };

        saveBotStats(type, recoveredStats);

        return recoveredStats;
      }

      return defaultStats;
    } catch (error) {
      console.warn("Erro ao carregar estatísticas:", error);
      return defaultStats;
    }
  }

  function saveBotStats(type, stats) {
    try {
      localStorage.setItem(`agar_bot_stats_${type}`, JSON.stringify(stats));
    } catch (error) {
      console.warn("Erro ao salvar estatísticas:", error);
    }
  }

  function resetAllBotStats() {
    const defaultStats = {
      attacks: 0,
      successfulAttacks: 0,
      failedAttacks: 0,
      massGained: 0,
      massLost: 0,
      deaths: 0,
      reward: 0,
    };

    for (const type of BOT_TYPES) {
      saveBotStats(type, { ...defaultStats });
    }

    updateBotStatsPanel();

    console.log("Todas as métricas dos bots foram zeradas.");
  }

  window.resetAllBotStats = resetAllBotStats;

  function updateBotStats(type, changes) {
    const stats = loadBotStats(type);

    for (const key in changes) {
      if (Object.prototype.hasOwnProperty.call(stats, key)) {
        stats[key] += changes[key];
      }
    }

    saveBotStats(type, stats);
  }

  function finishBotAttack(bot, successful) {
    if (!bot || bot.isPlayer || bot.currentAttackTargetId === null) {
      return;
    }

    if (successful) {
      bot.learning.successfulAttacks++;

      updateBotStats(bot.type, {
        successfulAttacks: 1,
      });
    } else {
      bot.learning.failedAttacks++;

      updateBotStats(bot.type, {
        failedAttacks: 1,
      });
    }

    // Encerrar a perseguição
    bot.currentAttackTargetId = null;
    bot.attackStartedAt = 0;
    bot.attackLostAt = null;
  }

  function createOwner(name, color, isPlayer, type = "player") {
    const x = randRange(250, WORLD_SIZE - 250);
    const y = randRange(250, WORLD_SIZE - 250);
    const initialMass = isPlayer ? INITIAL_MASS : randRange(24, 65);
    const savedLearning = loadBotLearning(type);
    return {
      id: nextOwnerId++,
      name,
      color,
      isPlayer,
      type,

      // Momento em que o bot nasceu
      bornAt: elapsedTime,
      cells: [createCell(x, y, initialMass)],
      splitCooldown: 0,
      ejectCooldown: 0,
      targetX: x,
      targetY: y,
      aiTimer: 0,

      // Controle de tentativas de ataque
      currentAttackTargetId: null,
      attackStartedAt: 0,
      attackLostAt: null,
      lastFailedTargetId: null,

      // Memória e aprendizado da IA
      learning: {
        attacks: 0,
        successfulAttacks: 0,
        failedAttacks: 0,
        massGained: 0,
        massLost: 0,
        deaths: 0,
        reward: 0,
        lastReward: 0,

        // Preferências que poderão ser ajustadas
        aggression:
          savedLearning?.aggression ?? (type === "aggressive" ? 0.75 : 0.35),

        riskTolerance:
          savedLearning?.riskTolerance ?? (type === "aggressive" ? 0.65 : 0.25),

        lastMass: initialMass,
      },

      alive: true,
    };
  }

  function spawnFood() {
    food.push({
      x: randRange(20, WORLD_SIZE - 20),
      y: randRange(20, WORLD_SIZE - 20),
      mass: randRange(1.6, 3.2),
      radius: randRange(5, 8.5),
      color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
    });
  }

  function getMaxFoodCount() {
    const worldArea = WORLD_SIZE * WORLD_SIZE;

    return Math.floor((worldArea / FOOD_AREA_SIZE) * FOOD_PER_AREA);
  }

  function spawnVirus(x = null, y = null, vx = 0, vy = 0) {
    viruses.push({
      x: x ?? randRange(100, WORLD_SIZE - 100),
      y: y ?? randRange(100, WORLD_SIZE - 100),
      vx,
      vy,
      mass: VIRUS_MASS,
      radius: massToRadius(VIRUS_MASS),
      feedCount: 0,
    });
  }

  function resetWorld() {
    owners = [];
    food = [];
    ejectedPellets = [];
    viruses = [];
    elapsedTime = 0;
    bestScore = INITIAL_MASS;
    nextOwnerId = 1;

    const maxFood = getMaxFoodCount();

    for (let i = 0; i < maxFood; i++) {
      spawnFood();
    }

    for (let i = 0; i < VIRUS_COUNT; i++) {
      spawnVirus();
    }

    let player = null;

    if (selectedGameMode !== "spectator") {
      const playerName = playerNameInput.value.trim() || "Jogador";

      player = createOwner(playerName, selectedColor, true, "player");

      owners.push(player);
    }

    for (let i = 0; i < BOT_COUNT; i++) {
      const name = BOT_NAMES[i % BOT_NAMES.length];
      const type = BOT_TYPES[i % BOT_TYPES.length];
      let color;
      if (type === "aggressive") {
        color = PALETTE[0];
      } else {
        color = PALETTE[11];
      }
      //const color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      owners.push(createOwner(name, color, false, type));
    }

    // Posição inicial da câmera
    if (player) {
      const startCell = player.cells[0];
      camera.x = startCell.x;
      camera.y = startCell.y;
    } else {
      // No espectador, começar acompanhando um bot
      const firstBot = owners.find((o) => o.alive);

      if (firstBot) {
        const center = getOwnerCenter(firstBot);
        camera.x = center.x;
        camera.y = center.y;
      }
    }

    camera.zoom = 1;
    camera.targetZoom = 1;
    camera.userZoom = 1;
  }

  // ==================== AÇÕES: DIVIDIR E EJETAR ====================
  function splitOwner(owner, targetX, targetY) {
    if (owner.splitCooldown > 0 || owner.cells.length >= MAX_CELLS_PER_OWNER)
      return;

    const totalMass = getOwnerTotalMass(owner);
    const mergeDelay = calculateMergeDelay(totalMass);

    const newCells = [];
    let didSplit = false;

    for (let i = 0; i < owner.cells.length; i++) {
      const cell = owner.cells[i];

      if (
        cell.mass >= MIN_SPLIT_MASS &&
        owner.cells.length + newCells.length < MAX_CELLS_PER_OWNER
      ) {
        // Cada célula calcula sua própria direção até o mesmo ponto
        const dx = targetX - cell.x;
        const dy = targetY - cell.y;
        const mag = Math.hypot(dx, dy);

        const nx = mag > 0.001 ? dx / mag : 1;
        const ny = mag > 0.001 ? dy / mag : 0;

        const halfMass = cell.mass / 2;

        cell.mass = halfMass;
        cell.radius = massToRadius(halfMass);
        cell.mergeTimer = mergeDelay;

        const launchSpeed = 780 + Math.sqrt(halfMass) * 10;
        const offset = cell.radius * 1.15;

        const spawned = createCell(
          clamp(cell.x + nx * offset, cell.radius, WORLD_SIZE - cell.radius),
          clamp(cell.y + ny * offset, cell.radius, WORLD_SIZE - cell.radius),
          halfMass,
          nx * launchSpeed,
          ny * launchSpeed,
          mergeDelay,
        );

        newCells.push(spawned);
        didSplit = true;
      }
    }

    if (didSplit) {
      owner.cells.push(...newCells);
      owner.splitCooldown = SPLIT_COOLDOWN;
    }
  }

  function ejectMass(owner, dirX, dirY) {
    if (owner.ejectCooldown > 0) return;

    const mag = Math.hypot(dirX, dirY);
    const nx = mag > 0.001 ? dirX / mag : 1;
    const ny = mag > 0.001 ? dirY / mag : 0;

    let ejected = false;
    for (let i = 0; i < owner.cells.length; i++) {
      const cell = owner.cells[i];
      if (cell.mass >= MIN_EJECT_MASS) {
        cell.mass -= EJECT_MASS_COST;
        cell.radius = massToRadius(cell.mass);
        const startDist = cell.radius + 14;
        ejectedPellets.push({
          x: clamp(cell.x + nx * startDist, 10, WORLD_SIZE - 10),
          y: clamp(cell.y + ny * startDist, 10, WORLD_SIZE - 10),
          vx: nx * 700,
          vy: ny * 700,
          mass: EJECT_MASS_COST * 0.85,
          radius: massToRadius(EJECT_MASS_COST * 0.85),
          color: owner.color,
          ownerId: owner.id,
          graceTimer: 0.25,
        });
        ejected = true;
      }
    }

    if (ejected) owner.ejectCooldown = EJECT_COOLDOWN;
  }

  // ==================== INTELIGÊNCIA ARTIFICIAL DOS BOTS ====================
  function findBestFood(center, targetX = null, targetY = null) {
    let bestFood = null;
    let bestScore = Infinity;

    const isEscaping = targetX !== null && targetY !== null;

    let dirX = 0;
    let dirY = 0;

    if (isEscaping) {
      const dx = targetX - center.x;
      const dy = targetY - center.y;
      const dist = Math.hypot(dx, dy) || 1;

      dirX = dx / dist;
      dirY = dy / dist;
    }

    for (let i = 0; i < food.length; i++) {
      const f = food[i];

      const dx = f.x - center.x;
      const dy = f.y - center.y;
      const dist = Math.hypot(dx, dy);

      let score;

      if (isEscaping) {
        // Distância na direção da fuga
        const forward = dx * dirX + dy * dirY;

        // Distância lateral em relação à rota
        const lateral = Math.abs(dx * dirY - dy * dirX);

        // Não pegar alimentos que estejam atrás ou muito afastados
        if (forward < 0 || forward > 650 || lateral > 100) {
          continue;
        }

        // Priorizar alimentos próximos da rota
        score = forward + lateral * 2 - f.mass * 5;
      } else {
        // Busca normal: priorizar alimentos próximos
        score = dist - f.mass * 5;
      }

      if (score < bestScore) {
        bestScore = score;
        bestFood = f;
      }
    }

    return bestFood;
  }

  function evaluateAttackTarget(bot) {
    let bestTarget = null;
    let bestScore = -Infinity;

    const aggression =
      bot.learning?.aggression ?? (bot.type === "aggressive" ? 0.75 : 0.35);

    const riskTolerance =
      bot.learning?.riskTolerance ?? (bot.type === "aggressive" ? 0.65 : 0.25);

    for (let i = 0; i < owners.length; i++) {
      const enemy = owners[i];

      if (enemy.id === bot.id || !enemy.alive) continue;

      const enemyTotalMass = getOwnerTotalMass(enemy);
      let enemyThreatDist = Infinity;

      // Primeiro, avaliar o risco representado por esse adversário
      for (let j = 0; j < enemy.cells.length; j++) {
        const enemyCell = enemy.cells[j];

        for (let k = 0; k < bot.cells.length; k++) {
          const myCell = bot.cells[k];

          const d = Math.hypot(enemyCell.x - myCell.x, enemyCell.y - myCell.y);

          if (
            enemyCell.mass > myCell.mass * EAT_MASS_RATIO &&
            d < enemyThreatDist
          ) {
            enemyThreatDist = d;
          }
        }
      }

      // Avaliar cada célula que pode ser capturada
      for (let j = 0; j < enemy.cells.length; j++) {
        const enemyCell = enemy.cells[j];

        for (let k = 0; k < bot.cells.length; k++) {
          const myCell = bot.cells[k];

          // Precisa ter vantagem suficiente para comer
          if (myCell.mass <= enemyCell.mass * EAT_MASS_RATIO) {
            continue;
          }

          const distance = Math.hypot(
            enemyCell.x - myCell.x,
            enemyCell.y - myCell.y,
          );

          if (distance > 1750) continue;

          // Evitar ataques com risco imediato
          if (enemyThreatDist < 180) continue;

          const distancePenalty = distance / 600;

          const riskPenalty =
            enemyThreatDist < 700 ? ((700 - enemyThreatDist) / 700) * 5 : 0;

          let score;

          if (bot.type === "strategic") {
            // Prefere alvos menores, mas aprende a assumir riscos
            score =
              3000 / (enemyTotalMass + 300) +
              ((myCell.mass - enemyCell.mass) / myCell.mass) *
                (1 - aggression * 0.3) -
              distancePenalty -
              riskPenalty * (1 - riskTolerance);
          } else if (bot.type === "aggressive") {
            // Prefere recompensas maiores e aprende a ser mais ousado
            score =
              Math.log1p(enemyTotalMass) * (2 + aggression * 2) +
              (enemyCell.mass / myCell.mass) * (1 + aggression) -
              distancePenalty -
              riskPenalty * (1 - riskTolerance);
          } else {
            continue;
          }

          if (score > bestScore) {
            bestScore = score;

            bestTarget = {
              cell: enemyCell,
              myCell: myCell,
              owner: enemy,
              ownerMass: enemyTotalMass,
              distance: distance,
              score: score,
              threatDistance: enemyThreatDist,
            };
          }
        }
      }
    }

    return bestTarget;
  }

  function updateBotLearning(bot) {
    if (!bot.learning) return;

    const learning = bot.learning;

    const rewardChange = learning.reward - learning.lastReward;

    // Atualizar referência da recompensa
    learning.lastReward = learning.reward;

    // Sem mudança no desempenho, não ajustar
    if (rewardChange === 0) return;

    if (rewardChange > 0) {
      // Resultado positivo: aumentar agressividade
      learning.aggression += 0.02;
      learning.riskTolerance += 0.01;
    } else {
      // Resultado negativo: reduzir agressividade
      learning.aggression -= 0.02;
      learning.riskTolerance -= 0.01;
    }

    // Limitar os valores
    learning.aggression = clamp(learning.aggression, 0.1, 1);

    learning.riskTolerance = clamp(learning.riskTolerance, 0.1, 1);
    // Salvar o aprendizado no navegador
    saveBotLearning(bot.type, learning);
  }

  function updateBotAI(bot, dt) {
    bot.aiTimer -= dt;
    if (bot.aiTimer > 0) return;
    bot.aiTimer = randRange(0.48, 0.6);
    updateBotLearning(bot);

    const center = getOwnerCenter(bot);

    if (!bot.cells.length) return;

    const myLargest = bot.cells.reduce(
      (max, c) => (c.mass > max.mass ? c : max),
      bot.cells[0],
    );

    let threat = null;
    let threatDist = Infinity;
    let nearestEnemy = null;
    let nearestEnemyDist = Infinity;

    // Localizar ameaças e adversários
    for (let i = 0; i < owners.length; i++) {
      const other = owners[i];

      if (other.id === bot.id || !other.alive) continue;

      for (let j = 0; j < other.cells.length; j++) {
        const oc = other.cells[j];

        for (let k = 0; k < bot.cells.length; k++) {
          const myCell = bot.cells[k];

          const d = Math.hypot(oc.x - myCell.x, oc.y - myCell.y);

          if (d < nearestEnemyDist) {
            nearestEnemy = oc;
            nearestEnemyDist = d;
          }

          if (oc.mass > myCell.mass * EAT_MASS_RATIO && d < threatDist) {
            threat = oc;
            threatDist = d;
          }
        }
      }
    }

    const attackOnly = getOwnerTotalMass(bot) >= 300;

    // Escolher alvo de acordo com a personalidade
    let attackTarget = null;

    if (bot.type === "strategic" || bot.type === "aggressive") {
      attackTarget = evaluateAttackTarget(bot);
    }

    // Verificar se o alvo anterior ainda existe
    if (bot.currentAttackTargetId !== null) {
      const currentTarget = owners.find(
        (owner) => owner.id === bot.currentAttackTargetId,
      );

      // Se o alvo morreu ou desapareceu, finalizar como fracasso
      if (!currentTarget || !currentTarget.alive) {
        finishBotAttack(bot, false);
      }
    }

    // Ataque prioritário
    if (attackTarget) {
      // Verificar se o bot mudou de adversário
      if (bot.currentAttackTargetId !== attackTarget.owner.id) {
        // A perseguição anterior terminou sem sucesso
        if (bot.currentAttackTargetId !== null) {
          finishBotAttack(bot, false);
        }

        // Iniciar nova perseguição
        bot.currentAttackTargetId = attackTarget.owner.id;
        bot.attackStartedAt = elapsedTime;
        bot.attackLostAt = null;

        updateBotStats(bot.type, {
          attacks: 1,
        });
      }

      // O alvo voltou a ser encontrado
      bot.attackLostAt = null;

      const prey = attackTarget.cell;
      const attackingCell = attackTarget.myCell;

      bot.targetX = prey.x;
      bot.targetY = prey.y;

      // Verificar se vale a pena dividir
      const canSplitKill = attackingCell.mass / 2 > prey.mass * EAT_MASS_RATIO;

      const inRange =
        attackTarget.distance > attackingCell.radius * 0.8 &&
        attackTarget.distance < attackingCell.radius * 3;

      if (
        canSplitKill &&
        inRange &&
        bot.cells.length < 8 &&
        attackingCell.mass >= MIN_SPLIT_MASS * 2.1
      ) {
        const chance = bot.type === "strategic" ? 0.85 : 0.95;

        if (Math.random() < chance) {
          splitOwner(bot, prey.x, prey.y);
        }
      }

      return;
    }

    // O bot perdeu o alvo
    if (bot.currentAttackTargetId !== null) {
      if (bot.attackLostAt === null) {
        bot.attackLostAt = elapsedTime;
      }

      // Após 3 segundos, finalizar como fracasso
      if (elapsedTime - bot.attackLostAt >= 3) {
        finishBotAttack(bot, false);
      }
    }

    // Fugir quando existir ameaça próxima
    const fleeRange = bot.type === "defensive" ? 520 : 180;

    if (threat && threatDist < fleeRange) {
      const dx = myLargest.x - threat.x;
      const dy = myLargest.y - threat.y;

      bot.targetX = clamp(myLargest.x + dx * 2.5, 60, WORLD_SIZE - 60);

      bot.targetY = clamp(myLargest.y + dy * 2.5, 60, WORLD_SIZE - 60);

      const escapeFood = findBestFood(myLargest, bot.targetX, bot.targetY);

      if (escapeFood) {
        bot.targetX = escapeFood.x;
        bot.targetY = escapeFood.y;
      }

      return;
    }

    // Bots grandes continuam procurando adversários
    if (attackOnly) {
      if (nearestEnemy) {
        bot.targetX = nearestEnemy.x;
        bot.targetY = nearestEnemy.y;
      } else {
        bot.targetX = randRange(120, WORLD_SIZE - 120);
        bot.targetY = randRange(120, WORLD_SIZE - 120);
      }

      return;
    }

    // Alimentação dos demais bots
    const bestFood = findBestFood(center);

    if (bestFood) {
      bot.targetX = bestFood.x;
      bot.targetY = bestFood.y;
    } else {
      bot.targetX = randRange(120, WORLD_SIZE - 120);
      bot.targetY = randRange(120, WORLD_SIZE - 120);
    }
  }

  // ==================== ATUALIZAÇÃO / FÍSICA ====================
  function explodeCell(owner, cellIndex, virus) {
    const cell = owner.cells[cellIndex];

    // Quantidade máxima permitida pela massa
    const possibleParts = Math.floor(cell.mass / MIN_SPLIT_MASS);

    // Respeitar o limite de 10 partes e o limite de células do dono
    const availableSlots = MAX_CELLS_PER_OWNER - owner.cells.length + 1;

    const parts = Math.min(VIRUS_MAX_SPLIT, possibleParts, availableSlots);

    // Não dividir se não for possível criar pelo menos 2 células
    if (parts < 2) return false;

    const massPerCell = cell.mass / parts;
    const mergeDelay = calculateMergeDelay(getOwnerTotalMass(owner));

    const newCells = [];

    // Direção entre o vírus e a célula
    const baseAngle = Math.atan2(cell.y - virus.y, cell.x - virus.x);

    for (let i = 0; i < parts; i++) {
      // Distribuir as células em volta da direção da explosão
      const angle = baseAngle + (Math.PI * 2 * i) / parts;

      const dx = Math.cos(angle);
      const dy = Math.sin(angle);

      const radius = massToRadius(massPerCell);

      const distance = virus.radius + radius + 12;

      const launchSpeed = 650;

      const newCell = createCell(
        clamp(cell.x + dx * distance, radius, WORLD_SIZE - radius),
        clamp(cell.y + dy * distance, radius, WORLD_SIZE - radius),
        massPerCell,
        dx * launchSpeed,
        dy * launchSpeed,
        mergeDelay,
      );

      newCells.push(newCell);
    }

    // Substituir a célula original pelas novas células
    owner.cells.splice(cellIndex, 1, ...newCells);

    return true;
  }

  function getLargestAliveBot() {
    let largestBot = null;
    let largestMass = 0;

    for (let i = 0; i < owners.length; i++) {
      const owner = owners[i];

      if (!owner.alive || owner.isPlayer) continue;

      const mass = getOwnerTotalMass(owner);

      if (mass > largestMass) {
        largestMass = mass;
        largestBot = owner;
      }
    }

    return largestBot;
  }

  function update(dt) {
    if (gameState !== "playing") return;

    elapsedTime += dt;

    // 1. Atualizar partículas ejetadas
    for (let i = ejectedPellets.length - 1; i >= 0; i--) {
      const p = ejectedPellets[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.06, dt);
      p.vy *= Math.pow(0.06, dt);
      if (p.graceTimer > 0) p.graceTimer -= dt;
      p.x = clamp(p.x, p.radius, WORLD_SIZE - p.radius);
      p.y = clamp(p.y, p.radius, WORLD_SIZE - p.radius);
    }

    // Atualizar movimento dos vírus lançados
    for (let i = 0; i < viruses.length; i++) {
      const virus = viruses[i];

      virus.x += virus.vx * dt;
      virus.y += virus.vy * dt;

      // Reduzir gradualmente a velocidade
      const friction = Math.pow(0.35, dt);
      virus.vx *= friction;
      virus.vy *= friction;

      // Limites do mapa
      virus.x = clamp(virus.x, virus.radius, WORLD_SIZE - virus.radius);
      virus.y = clamp(virus.y, virus.radius, WORLD_SIZE - virus.radius);
    }

    // 2. Atualizar donos e suas células
    const player = owners.find((o) => o.isPlayer);
    const worldMouseX = camera.x + (mouse.x - canvas.width / 2) / camera.zoom;
    const worldMouseY = camera.y + (mouse.y - canvas.height / 2) / camera.zoom;

    for (let i = 0; i < owners.length; i++) {
      const owner = owners[i];
      if (!owner.alive) continue;

      // Aplicar decaimento de massa
      applyMassDecay(owner, dt);

      if (owner.splitCooldown > 0) owner.splitCooldown -= dt;

      if (owner.splitCooldown > 0) owner.splitCooldown -= dt;
      if (owner.ejectCooldown > 0) owner.ejectCooldown -= dt;

      if (owner.isPlayer) {
        owner.targetX = worldMouseX;
        owner.targetY = worldMouseY;
      } else {
        updateBotAI(owner, dt);
      }

      // Movimentar cada célula do dono
      for (let j = 0; j < owner.cells.length; j++) {
        const cell = owner.cells[j];
        if (cell.mergeTimer > 0)
          cell.mergeTimer = Math.max(0, cell.mergeTimer - dt);

        const dx = owner.targetX - cell.x;
        const dy = owner.targetY - cell.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 1) {
          const speed = radiusToSpeed(cell.radius);
          const factor = clamp(dist / 80, 0.25, 1);
          const movement = Math.min(speed * factor * dt, dist);

          cell.x += (dx / dist) * movement;
          cell.y += (dy / dist) * movement;
        }

        // Aplicar impulso residual (de split)
        if (Math.abs(cell.vx) > 1 || Math.abs(cell.vy) > 1) {
          cell.x += cell.vx * dt;
          cell.y += cell.vy * dt;
          const damp = Math.pow(0.05, dt);
          cell.vx *= damp;
          cell.vy *= damp;
        }

        // Limites do mapa
        cell.x = clamp(cell.x, cell.radius, WORLD_SIZE - cell.radius);
        cell.y = clamp(cell.y, cell.radius, WORLD_SIZE - cell.radius);
      }

      // Separação ou junção automática entre células do mesmo dono
      for (let a = 0; a < owner.cells.length; a++) {
        for (let b = owner.cells.length - 1; b > a; b--) {
          const c1 = owner.cells[a];
          const c2 = owner.cells[b];
          const dx = c2.x - c1.x;
          const dy = c2.y - c1.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const minDist = c1.radius + c2.radius;

          const canMerge = c1.mergeTimer <= 0 && c2.mergeTimer <= 0;

          if (canMerge) {
            // Puxar suavemente para facilitar a junção automática
            if (dist < minDist * 1.15) {
              if (dist < Math.max(c1.radius, c2.radius) * 0.95) {
                // Fundir em uma única célula
                c1.x = (c1.x * c1.mass + c2.x * c2.mass) / (c1.mass + c2.mass);
                c1.y = (c1.y * c1.mass + c2.y * c2.mass) / (c1.mass + c2.mass);
                c1.mass += c2.mass;
                c1.radius = massToRadius(c1.mass);
                owner.cells.splice(b, 1);
                continue;
              } else {
                const pull = (30 / Math.max(1, owner.cells.length - 1)) * dt;
                c1.x += (dx / dist) * pull;
                c1.y += (dy / dist) * pull;
                c2.x -= (dx / dist) * pull;
                c2.y -= (dy / dist) * pull;
              }
            }
          } else if (dist < minDist) {
            // Manter separadas durante o período de espera
            const overlap = (minDist - dist) * 0.5;
            const nx = dx / dist;
            const ny = dy / dist;
            c1.x -= nx * overlap;
            c1.y -= ny * overlap;
            c2.x += nx * overlap;
            c2.y += ny * overlap;
          }
        }
      }
    }

    // 3. Colisão entre células e vírus
    for (let i = 0; i < owners.length; i++) {
      const owner = owners[i];

      if (!owner.alive) continue;

      for (let j = owner.cells.length - 1; j >= 0; j--) {
        const cell = owner.cells[j];

        for (let k = 0; k < viruses.length; k++) {
          const virus = viruses[k];

          const dx = cell.x - virus.x;
          const dy = cell.y - virus.y;
          const dist = Math.hypot(dx, dy);

          if (dist < cell.radius + virus.radius) {
            // Explodir a célula
            const exploded = explodeCell(owner, j, virus);

            if (exploded) {
              // Remover o vírus que provocou a explosão
              viruses.splice(k, 1);

              // Criar outro vírus em uma posição aleatória
              spawnVirus();
            }

            break;
          }
        }
      }
    }
    // 3. Comer partículas de alimentação
    for (let i = 0; i < owners.length; i++) {
      const owner = owners[i];
      if (!owner.alive) continue;

      for (let j = 0; j < owner.cells.length; j++) {
        const cell = owner.cells[j];

        for (let k = food.length - 1; k >= 0; k--) {
          const f = food[k];
          const dx = cell.x - f.x;
          const dy = cell.y - f.y;
          const r = cell.radius;
          if (Math.abs(dx) > r || Math.abs(dy) > r) continue;
          if (dx * dx + dy * dy < r * r) {
            cell.mass += f.mass;
            cell.radius = massToRadius(cell.mass);
            food.splice(k, 1);

            if (food.length < getMaxFoodCount()) {
              spawnFood();
            }
          }
        }

        // Comer partículas ejetadas
        for (let k = ejectedPellets.length - 1; k >= 0; k--) {
          const p = ejectedPellets[k];
          if (p.ownerId === owner.id && p.graceTimer > 0) continue;
          const dx = cell.x - p.x;
          const dy = cell.y - p.y;
          const r = cell.radius;
          if (Math.abs(dx) > r || Math.abs(dy) > r) continue;
          if (dx * dx + dy * dy < r * r) {
            cell.mass += p.mass;
            cell.radius = massToRadius(cell.mass);
            ejectedPellets.splice(k, 1);
          }
        }
        // Alimentar vírus com partículas ejetadas
        // Alimentar vírus com partículas ejetadas
        for (let i = ejectedPellets.length - 1; i >= 0; i--) {
          const pellet = ejectedPellets[i];

          for (let j = 0; j < viruses.length; j++) {
            const virus = viruses[j];

            const dx = pellet.x - virus.x;
            const dy = pellet.y - virus.y;
            const dist = Math.hypot(dx, dy);

            if (dist < virus.radius + pellet.radius) {
              // Registrar a direção REAL do disparo
              const speed = Math.hypot(pellet.vx, pellet.vy) || 1;

              const dirX = pellet.vx / speed;
              const dirY = pellet.vy / speed;

              virus.feedCount++;

              ejectedPellets.splice(i, 1);

              if (virus.feedCount >= VIRUS_FEED_LIMIT) {
                // Lançar o novo vírus para a frente
                const launchSpeed = 600;
                const launchDistance = virus.radius + 35;

                const newX = clamp(
                  virus.x + dirX * launchDistance,
                  100,
                  WORLD_SIZE - 100,
                );

                const newY = clamp(
                  virus.y + dirY * launchDistance,
                  100,
                  WORLD_SIZE - 100,
                );

                spawnVirus(newX, newY, dirX * launchSpeed, dirY * launchSpeed);

                // Reiniciar alimentação do vírus original
                virus.feedCount = 0;
              }

              break;
            }
          }
        }
      }
    }

    // 4. Colisão célula vs célula (entre donos diferentes)
    for (let i = 0; i < owners.length; i++) {
      const o1 = owners[i];
      if (!o1.alive) continue;
      for (let j = 0; j < owners.length; j++) {
        if (i === j) continue;
        const o2 = owners[j];
        if (!o2.alive) continue;

        for (let a = 0; a < o1.cells.length; a++) {
          const c1 = o1.cells[a];
          for (let b = o2.cells.length - 1; b >= 0; b--) {
            const c2 = o2.cells[b];
            if (c1.mass <= c2.mass * EAT_MASS_RATIO) continue;

            const dx = c1.x - c2.x;
            const dy = c1.y - c2.y;
            const eatDist = c1.radius - c2.radius * 0.35;
            if (dx * dx + dy * dy < eatDist * eatDist) {
              // Registrar aprendizado da captura
              if (!o1.isPlayer && o1.learning) {
                o1.learning.massGained += c2.mass;
                o1.learning.reward += c2.mass;

                updateBotStats(o1.type, {
                  massGained: c2.mass,
                });
              }

              if (!o2.isPlayer && o2.learning) {
                o2.learning.massLost += c2.mass;
                o2.learning.reward -= c2.mass;

                updateBotStats(o2.type, {
                  massLost: c2.mass,
                });
              }
              // Atualizar recompensa acumulada
              if (!o1.isPlayer && o1.learning) {
                updateBotStats(o1.type, {
                  reward: c2.mass,
                });
              }

              if (!o2.isPlayer && o2.learning) {
                updateBotStats(o2.type, {
                  reward: -c2.mass,
                });
              }

              c1.mass += c2.mass;
              c1.radius = massToRadius(c1.mass);
              o2.cells.splice(b, 1);
            }
          }
        }

        if (o2.cells.length === 0) {
          // Registrar sucesso somente se o bot estava perseguindo
          // exatamente o adversário que acabou de eliminar
          if (
            !o1.isPlayer &&
            o1.learning &&
            o1.currentAttackTargetId === o2.id
          ) {
            finishBotAttack(o1, true);

            o1.learning.reward += 100;

            updateBotStats(o1.type, {
              reward: 100,
            });
          }

          // Registrar morte do bot eliminado
          if (!o2.isPlayer && o2.learning) {
            o2.learning.deaths++;
            o2.learning.reward -= 100;

            updateBotStats(o2.type, {
              deaths: 1,
              reward: -100,
            });

            // Encerrar eventual perseguição do bot eliminado
            o2.currentAttackTargetId = null;
            o2.attackStartedAt = 0;
            o2.attackLostAt = null;
          }

          o2.alive = false;

          if (
            !o2.isPlayer &&
            (selectedGameMode === "normal" || selectedGameMode === "spectator")
          ) {
            // Reaparecer bot para manter a arena ativa
            const name =
              BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
            const type =
              BOT_TYPES[Math.floor(Math.random() * BOT_TYPES.length)];
            let color;
            if (type === "aggressive") {
              color = PALETTE[0];
            } else {
              color = PALETTE[11];
            }

            owners[j] = createOwner(name, color, false, type);
          }
        }
      }
    }

    // 5. Atualizar câmera conforme o modo de jogo

    if (selectedGameMode === "spectator") {
      const targetBot = getLargestAliveBot();

      if (targetBot) {
        const center = getOwnerCenter(targetBot);
        const totalMass = center.totalMass;

        if (totalMass > bestScore) {
          bestScore = totalMass;
        }

        camera.x = WORLD_SIZE / 2; // (center.x - camera.x) * clamp(dt * 5, 0, 1);
        camera.y = WORLD_SIZE / 2; // (center.y - camera.y) * clamp(dt * 5, 0, 1);

        const zoomFactor = 1 / Math.pow(Math.max(1, totalMass / 38), 0.28);

        camera.targetZoom = clamp(zoomFactor * camera.userZoom, 0.02, 3);
        camera.zoom += (camera.targetZoom - camera.zoom) * clamp(dt * 4, 0, 1);
      } else {
        // Todos os bots foram eliminados
        endGame();
      }
    } else if (player && player.alive && player.cells.length > 0) {
      const center = getOwnerCenter(player);
      const totalMass = center.totalMass;

      if (totalMass > bestScore) bestScore = totalMass;

      camera.x += (center.x - camera.x) * clamp(dt * 8, 0, 1);
      camera.y += (center.y - camera.y) * clamp(dt * 8, 0, 1);

      const zoomFactor = 1 / Math.pow(Math.max(1, totalMass / 38), 0.28);

      camera.targetZoom = clamp(zoomFactor * camera.userZoom, 0.16, 2.5);
      camera.zoom += (camera.targetZoom - camera.zoom) * clamp(dt * 4, 0, 1);
    } else if (player && !player.alive) {
      endGame();
    }

    // 6. Atualizar HUD a cada ~0.12s
    uiTimer += dt;
    if (uiTimer >= 0.12) {
      uiTimer = 0;
      updateHUD(player);
    }
  }

  function updateBotStatsPanel() {
    const numberFormat = new Intl.NumberFormat("pt-BR", {
      maximumFractionDigits: 0,
    });

    const botTypes = ["aggressive", "strategic"];

    for (const type of botTypes) {
      const stats = loadBotStats(type);

      const prefix = type;

      const attacks = Number(stats.attacks) || 0;
      const success = Number(stats.successfulAttacks) || 0;
      const failed = Number(stats.failedAttacks) || 0;

      const pending = Math.max(0, attacks - success - failed);

      const rate = attacks > 0 ? (success / attacks) * 100 : 0;

      const setValue = (field, value) => {
        const element = document.getElementById(prefix + field);

        if (element) {
          element.textContent = value;
        }
      };

      setValue("Attacks", numberFormat.format(attacks));
      setValue("Success", numberFormat.format(success));
      setValue("Failed", numberFormat.format(failed));
      setValue("Pending", numberFormat.format(pending));

      setValue(
        "Rate",
        rate.toLocaleString("pt-BR", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }) + "%",
      );

      setValue("Gained", numberFormat.format(stats.massGained || 0));

      setValue("Lost", numberFormat.format(stats.massLost || 0));

      setValue("Deaths", numberFormat.format(stats.deaths || 0));

      setValue("Reward", numberFormat.format(stats.reward || 0));

      // Atualizar aprendizado da IA
      const learning = loadBotLearning(type) || {};

      const aggression = Number(learning.aggression);
      const risk = Number(learning.riskTolerance);

      const updateLearning = (field, value) => {
        const valid = Number.isFinite(value)
          ? Math.max(0, Math.min(1, value))
          : null;

        const valueElement = document.getElementById(prefix + field);
        const barElement = document.getElementById(prefix + field + "Bar");

        if (valueElement) {
          valueElement.textContent =
            valid === null ? "--" : valid.toFixed(2).replace(".", ",");
        }

        if (barElement) {
          barElement.style.width = valid === null ? "0%" : valid * 100 + "%";
        }
      };

      updateLearning("Aggression", aggression);
      updateLearning("Risk", risk);
    }
  }

  function updateHUD(player) {
    const currentMass =
      player && player.alive ? Math.floor(getOwnerTotalMass(player)) : 0;
    massDisplay.textContent = currentMass;
    scoreDisplay.textContent = Math.floor(bestScore);
    timeDisplay.textContent = formatTime(elapsedTime);

    const ranking = owners
      .filter((o) => o.alive)
      .map((o) => ({
        name: o.name,
        mass: Math.floor(getOwnerTotalMass(o)),
        isPlayer: o.isPlayer,
        bornAt: o.bornAt,
      }))
      .sort((a, b) => b.mass - a.mass)
      .slice(0, 10);

    leaderboardList.innerHTML = ranking
      .map((entry) => {
        const survivalTime = formatTime(elapsedTime - entry.bornAt);
        const timeLabel = entry.isPlayer
          ? ""
          : ` <small>${survivalTime}</small>`;

        return `<li class="${entry.isPlayer ? "me" : ""}">${entry.name} (${entry.mass})${timeLabel}</li>`;
      })
      .join("");

    updateBotStatsPanel();
  }

  // ==================== RENDERIZAÇÃO ====================
  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#f4f7fb";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    const halfW = canvas.width / 2 / camera.zoom;
    const halfH = canvas.height / 2 / camera.zoom;
    const viewLeft = camera.x - halfW - 60;
    const viewRight = camera.x + halfW + 60;
    const viewTop = camera.y - halfH - 60;
    const viewBottom = camera.y + halfH + 60;

    // Grade discreta
    const gridSize = 60;
    const startX = Math.max(0, Math.floor(viewLeft / gridSize) * gridSize);
    const endX = Math.min(
      WORLD_SIZE,
      Math.ceil(viewRight / gridSize) * gridSize,
    );
    const startY = Math.max(0, Math.floor(viewTop / gridSize) * gridSize);
    const endY = Math.min(
      WORLD_SIZE,
      Math.ceil(viewBottom / gridSize) * gridSize,
    );

    ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += gridSize) {
      ctx.moveTo(x, Math.max(0, viewTop));
      ctx.lineTo(x, Math.min(WORLD_SIZE, viewBottom));
    }
    for (let y = startY; y <= endY; y += gridSize) {
      ctx.moveTo(Math.max(0, viewLeft), y);
      ctx.lineTo(Math.min(WORLD_SIZE, viewRight), y);
    }
    ctx.stroke();

    // Limites físicos do mapa
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    // Vírus pretos
    for (let i = 0; i < viruses.length; i++) {
      const virus = viruses[i];

      if (
        virus.x < viewLeft ||
        virus.x > viewRight ||
        virus.y < viewTop ||
        virus.y > viewBottom
      )
        continue;

      ctx.beginPath();

      const spikes = 16;

      for (let j = 0; j < spikes * 2; j++) {
        const angle = (Math.PI * 2 * j) / (spikes * 2);
        const radius = j % 2 === 0 ? virus.radius : virus.radius * 0.83;

        const x = virus.x + Math.cos(angle) * radius;
        const y = virus.y + Math.sin(angle) * radius;

        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.closePath();

      ctx.fillStyle = "#111827";
      ctx.fill();

      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Partículas de comida
    for (let i = 0; i < food.length; i++) {
      const f = food[i];
      if (
        f.x < viewLeft ||
        f.x > viewRight ||
        f.y < viewTop ||
        f.y > viewBottom
      )
        continue;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Partículas ejetadas
    for (let i = 0; i < ejectedPellets.length; i++) {
      const p = ejectedPellets[i];
      if (
        p.x < viewLeft ||
        p.x > viewRight ||
        p.y < viewTop ||
        p.y > viewBottom
      )
        continue;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ordenar todas as células por massa (maiores por cima)
    const renderList = [];
    for (let i = 0; i < owners.length; i++) {
      const o = owners[i];
      if (!o.alive) continue;
      for (let j = 0; j < o.cells.length; j++) {
        const c = o.cells[j];
        if (
          c.x + c.radius < viewLeft ||
          c.x - c.radius > viewRight ||
          c.y + c.radius < viewTop ||
          c.y - c.radius > viewBottom
        )
          continue;
        renderList.push({ cell: c, owner: o });
      }
    }
    renderList.sort((a, b) => a.cell.mass - b.cell.mass);

    for (let i = 0; i < renderList.length; i++) {
      const { cell, owner } = renderList[i];
      ctx.fillStyle = owner.color;
      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.lineWidth = Math.max(2, cell.radius * 0.08);

      ctx.beginPath();
      ctx.arc(cell.x, cell.y, cell.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Nome no centro
      const fontSize = Math.max(11, cell.radius * 0.42);
      ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = Math.max(2, fontSize * 0.14);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillStyle = "#ffffff";
      ctx.strokeText(owner.name, cell.x, cell.y);
      ctx.fillText(owner.name, cell.x, cell.y);
    }

    renderMinimap();
  }

  function renderMinimap() {
    const w = minimap.width;
    const h = minimap.height;
    const scale = w / WORLD_SIZE;

    mctx.clearRect(0, 0, w, h);
    for (let i = 0; i < owners.length; i++) {
      const o = owners[i];
      if (!o.alive) continue;
      for (let j = 0; j < o.cells.length; j++) {
        const c = o.cells[j];
        mctx.fillStyle = o.isPlayer ? "#60a5fa" : o.color;
        const r = Math.max(o.isPlayer ? 3.5 : 2, c.radius * scale);
        mctx.beginPath();
        mctx.arc(c.x * scale, c.y * scale, r, 0, Math.PI * 2);
        mctx.fill();
      }
    }
  }

  // ==================== LOOP PRINCIPAL ====================
  function loop(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;
    const dt = Math.min((timestamp - lastFrameTime) / 1000, 0.05);
    lastFrameTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ==================== CONTROLES E EVENTOS ====================
  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function startGame(mode = selectedGameMode) {
    selectedGameMode = mode;

    resetWorld();

    gameState = "playing";

    startScreen.classList.add("hidden");
    gameOverScreen.classList.add("hidden");
    hud.classList.remove("hidden");
  }

  function endGame() {
    // Evitar exibir a tela de morte repetidamente
    if (!gameOverScreen.classList.contains("hidden")) return;

    // NÃO alterar gameState para gameover
    // A partida continuará em execução

    finalScoreEl.textContent = Math.floor(bestScore);
    finalTimeEl.textContent = formatTime(elapsedTime);

    hud.classList.add("hidden");
    gameOverScreen.classList.remove("hidden");
  }

  function pauseGame() {
    if (gameState !== "playing") return;

    gameState = "paused";

    pauseScreen.classList.remove("hidden");

    // Só mostrar essa opção quando estiver no modo espectador
    if (selectedGameMode === "spectator") {
      exitSpectatorBtn.classList.remove("hidden");
    } else {
      exitSpectatorBtn.classList.add("hidden");
    }
  }

  function continueGame() {
    gameState = "playing";
    pauseScreen.classList.add("hidden");
  }

  function exitSpectator() {
    if (selectedGameMode !== "spectator") return;

    pauseScreen.classList.add("hidden");
    gameOverScreen.classList.remove("hidden");
    hud.classList.add("hidden");

    gameState = "paused";
  }

  function rejoinGame() {
    // Remover o jogador antigo, que está morto
    owners = owners.filter((owner) => !owner.isPlayer);

    // Criar um novo jogador
    const playerName = playerNameInput.value.trim() || "Jogador";

    const player = createOwner(playerName, selectedColor, true, "player");

    owners.push(player);
    selectedGameMode = "normal";

    // Posicionar a câmera no novo jogador
    camera.x = player.cells[0].x;
    camera.y = player.cells[0].y;
    camera.zoom = 1;
    camera.targetZoom = 1;
    camera.userZoom = 1;

    // Fechar tela de morte
    gameOverScreen.classList.add("hidden");
    hud.classList.remove("hidden");

    // Garantir que a partida continue rodando
    gameState = "playing";
  }

  function spectateGame() {
    // Remover o jogador morto
    owners = owners.filter((owner) => !owner.isPlayer);

    // Ativar acompanhamento dos bots
    selectedGameMode = "spectator";

    // Encontrar o maior bot vivo
    const targetBot = getLargestAliveBot();

    if (targetBot) {
      const center = getOwnerCenter(targetBot);

      camera.x = center.x;
      camera.y = center.y;
    }

    // Fechar tela de morte
    gameOverScreen.classList.add("hidden");

    // Mostrar HUD
    hud.classList.remove("hidden");

    // Continuar a partida
    gameState = "playing";
  }

  function buildColorPicker() {
    colorPicker.innerHTML = "";
    PALETTE.forEach((color) => {
      const swatch = document.createElement("div");
      swatch.className =
        "color-swatch" + (color === selectedColor ? " selected" : "");
      swatch.style.backgroundColor = color;
      swatch.addEventListener("click", () => {
        selectedColor = color;
        document
          .querySelectorAll(".color-swatch")
          .forEach((el) => el.classList.remove("selected"));
        swatch.classList.add("selected");
      });
      colorPicker.appendChild(swatch);
    });
  }

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();

    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
  });

  window.addEventListener(
    "wheel",
    (e) => {
      if (gameState !== "playing") return;

      e.preventDefault();
      const zoomStep = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      camera.userZoom = clamp(camera.userZoom * zoomStep, 0.4, 3);
    },
    { passive: false },
  );

  window.addEventListener("keydown", (e) => {
    if (gameState !== "playing") return;
    const player = owners.find((o) => o.isPlayer && o.alive);
    if (!player) return;

    const worldMouseX = camera.x + (mouse.x - canvas.width / 2) / camera.zoom;
    const worldMouseY = camera.y + (mouse.y - canvas.height / 2) / camera.zoom;
    const center = getOwnerCenter(player);
    const dx = worldMouseX - center.x;
    const dy = worldMouseY - center.y;

    if (e.code === "Space") {
      e.preventDefault();
      splitOwner(player, worldMouseX, worldMouseY);
    } else if (e.key === "w" || e.key === "W") {
      ejectMass(player, dx, dy);
    }
  });

  const btnSurvival = document.getElementById("btnSurvival");
  const btnSpectator = document.getElementById("btnSpectator");

  playBtn.addEventListener("click", () => {
    startGame("normal");
  });

  btnSurvival.addEventListener("click", () => {
    startGame("survival");
  });

  btnSpectator.addEventListener("click", () => {
    startGame("spectator");
  });

  restartBtn.addEventListener("click", () => {
    rejoinGame();
  });

  // Botão CONTINUAR
  continueBtn.addEventListener("click", () => {
    continueGame();
  });

  // Botão SAIR DO MODO ESPECTADOR
  exitSpectatorBtn.addEventListener("click", () => {
    exitSpectator();
  });

  // Botão VOLTAR AO MENU INICIAL
  mainMenuBtn.addEventListener("click", () => {
    pauseScreen.classList.add("hidden");
    gameOverScreen.classList.add("hidden");
    hud.classList.add("hidden");
    startScreen.classList.remove("hidden");

    gameState = "menu";
  });

  // Tecla ESC
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;

    // Se o menu de pausa estiver aberto, fecha e continua
    if (!pauseScreen.classList.contains("hidden")) {
      continueGame();
      return;
    }

    // Se a partida estiver rodando, abre a pausa
    if (gameState === "playing") {
      pauseGame();
    }
  });

  spectatorBtn.addEventListener("click", () => {
    spectateGame();
  });

  // Inicialização
  resizeCanvas();
  buildColorPicker();
  requestAnimationFrame(loop);
})();
