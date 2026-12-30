(() => {
  "use strict";

  // ==================== CONFIGURAÇÕES ====================
  const DEFAULT_WORLD_SIZE = 6000;
  const TEAM_BATTLE_WORLD_SIZE = 2000;
  let WORLD_SIZE = DEFAULT_WORLD_SIZE;
  const FOOD_COUNT = 5500;
  const FOOD_PER_AREA = 2; // Comidas por 10.000 unidades²
  const FOOD_AREA_SIZE = 10000;
  const BOT_COUNT = 100;
  const INITIAL_MASS = 36;
  const MAX_CELLS_PER_OWNER = 16;
  const MIN_SPLIT_MASS = 38;
  const MIN_EJECT_MASS = 34;
  const EJECT_MASS_COST = 14;
  const EAT_MASS_RATIO = 1.18; // Diferença mínima de massa para devorar
  const MAX_ATTACK_DURATION = 8;
  const ATTACK_LOST_TIMEOUT = 3;
  const ATTACK_RETRY_COOLDOWN = 4;
  const ATTACK_SWITCH_SCORE_MARGIN = 0.75;
  const SPLIT_COOLDOWN = 0.0; // Segundos entre divisões
  const EJECT_COOLDOWN = 0.0; // Segundos entre ejeções
  const BOT_RESPAWN_MODE = "no-respawn";
  const VIRUS_COUNT = 3;
  const VIRUS_MASS = 100;
  const VIRUS_FEED_LIMIT = 7;
  const VIRUS_MAX_SPLIT = 10;
  const DECAY_START_MASS = 10000;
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
  const botPolicies = new Map();
  const botStatsCache = new Map();
  const pendingBotStats = new Set();
  let botStatsSaveTimer = null;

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
  const botStatsToggleBtn = document.getElementById("botStatsToggle");
  const botStatsContent = document.getElementById("botStatsContent");
  const botDebugToggleBtn = document.getElementById("botDebugToggle");
  const resetBotStatsBtn = document.getElementById("resetBotStats");
  const controlsHelpBtn = document.getElementById("controlsHelp");
  const helpToast = document.getElementById("helpToast");
  const finalScoreEl = document.getElementById("finalScore");
  const finalTimeEl = document.getElementById("finalTime");

  // ==================== ESTADO GLOBAL ====================
  let selectedColor = PALETTE[6];
  let gameState = "menu"; // 'menu' | 'playing' | 'gameover'
  let selectedGameMode = "normal";
  let botDebugEnabled = false;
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
  let foodRevision = 0;
  let foodClusterGrid = null;
  let foodClusterGridRevision = -1;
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
    // Base de 10s + crescimento proporcional à massa (limitado a 10s)
    return clamp(10 + totalMass * 0.035, 1, 10);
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

  const PERSONALITY_PROFILES = {
    aggressive: {
      type: "aggressive",
      aggression: 0.80,
      riskTolerance: 0.80,
      patience: 0.30,
      curiosity: 0.70,
      precision: 0.65,
      impulsivity: 0.75,
    },
    strategic: {
      type: "strategic",
      aggression: 0.35,
      riskTolerance: 0.25,
      patience: 0.85,
      curiosity: 0.55,
      precision: 0.90,
      impulsivity: 0.20,
    },
  };

  function getBotAttributeMinimum(type, key) {
    if (key === "aggression" && type === "aggressive") return 0.55;
    if (key === "riskTolerance") return type === "aggressive" ? 0.55 : 0.18;
    return 0.1;
  }

  function createBotPersonality(type) {
    const base = PERSONALITY_PROFILES[type] || PERSONALITY_PROFILES.strategic;
    const copy = { ...base };
    for (const key of ["aggression", "riskTolerance", "patience", "curiosity", "precision", "impulsivity"]) {
      const minimum = getBotAttributeMinimum(type, key);
      copy[key] = clamp(copy[key] + randRange(-0.08, 0.08), minimum, 1);
    }
    return copy;
  }

  function loadBotLearning(type) {
    if (typeof window === "undefined" || !window.localStorage) return null;
    try {
      const saved = window.localStorage.getItem(`agar_bot_learning_${type}`);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!parsed || parsed.version !== 1) return null;
      return parsed;
    } catch (error) {
      console.warn(`Erro ao carregar aprendizado dos bots ${type}:`, error);
      return null;
    }
  }

  function saveBotLearning(type, learning) {
    if (typeof window === "undefined" || !window.localStorage) return;
    const valid = { version: 1, type, updatedAt: Date.now() };
    for (const key of ["aggression", "riskTolerance", "patience", "curiosity", "precision", "impulsivity"]) {
      const value = Number(learning[key]);
      const minimum = getBotAttributeMinimum(type, key);
      valid[key] = Number.isFinite(value) ? clamp(value, minimum, 1) : PERSONALITY_PROFILES[type][key];
    }
    try {
      window.localStorage.setItem(`agar_bot_learning_${type}`, JSON.stringify(valid));
    } catch (error) {
      console.warn(`Erro ao salvar aprendizado dos bots ${type}:`, error);
    }
  }

  function getBotPolicy(type) {
    if (botPolicies.has(type)) return botPolicies.get(type);

    const profile = createBotPersonality(type);
    const saved = loadBotLearning(type);
    if (saved) {
      for (const key of ["aggression", "riskTolerance", "patience", "curiosity", "precision", "impulsivity"]) {
        const value = Number(saved[key]);
        const minimum = getBotAttributeMinimum(type, key);
        if (Number.isFinite(value)) profile[key] = clamp(value, minimum, 1);
      }
    }
    botPolicies.set(type, profile);
    return profile;
  }

  function loadBotStats(type) {
    if (botStatsCache.has(type)) return botStatsCache.get(type);

    const defaultStats = {
      version: 1,
      attacks: 0,
      successes: 0,
      failures: 0,
      pendingAttacks: 0,
      massGained: 0,
      massLost: 0,
      deaths: 0,
      totalReward: 0,
    };

    try {
      const saved = typeof window !== "undefined" && window.localStorage
        ? window.localStorage.getItem(`agar_bot_stats_${type}`)
        : null;

      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed || typeof parsed !== "object") throw new Error("Estatísticas inválidas");
        const stats = { ...defaultStats };
        for (const key of ["attacks", "successes", "failures", "pendingAttacks", "massGained", "massLost", "deaths", "totalReward"]) {
          const value = Number(parsed[key]);
          if (Number.isFinite(value) && (key === "totalReward" || value >= 0)) stats[key] = value;
        }
        if (parsed.successfulAttacks !== undefined) stats.successes = Number(parsed.successfulAttacks) || stats.successes;
        if (parsed.failedAttacks !== undefined) stats.failures = Number(parsed.failedAttacks) || stats.failures;
        if (parsed.reward !== undefined) stats.totalReward = Number(parsed.reward) || stats.totalReward;
        botStatsCache.set(type, stats);
        return stats;
      }

      botStatsCache.set(type, defaultStats);
      return defaultStats;
    } catch (error) {
      console.warn("Erro ao carregar estatísticas:", error);
      botStatsCache.set(type, defaultStats);
      return defaultStats;
    }
  }

  function saveBotStats(type, stats) {
    botStatsCache.set(type, { ...stats });
    pendingBotStats.delete(type);

    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(`agar_bot_stats_${type}`, JSON.stringify({ version: 1, ...stats }));
      }
    } catch (error) {
      console.warn("Erro ao salvar estatísticas:", error);
    }
  }

  function flushBotStats() {
    if (botStatsSaveTimer !== null) {
      clearTimeout(botStatsSaveTimer);
      botStatsSaveTimer = null;
    }

    for (const type of pendingBotStats) {
      const stats = botStatsCache.get(type);
      if (stats) saveBotStats(type, stats);
    }
  }

  function scheduleBotStatsSave(type) {
    pendingBotStats.add(type);
    if (botStatsSaveTimer !== null) return;

    botStatsSaveTimer = window.setTimeout(flushBotStats, 500);
  }

  window.addEventListener("pagehide", flushBotStats);

  function resetAllBotStats() {
    const defaultStats = {
      version: 1,
      attacks: 0,
      successes: 0,
      failures: 0,
      pendingAttacks: 0,
      massGained: 0,
      massLost: 0,
      deaths: 0,
      totalReward: 0,
    };

    for (const type of BOT_TYPES) {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.removeItem(`agar_bot_learning_${type}`);
          window.localStorage.removeItem(`agar_bot_stats_${type}`);
        }
      } catch (error) {
        console.warn("Erro ao limpar dados dos bots:", error);
      }
      botPolicies.delete(type);
      botStatsCache.set(type, { ...defaultStats });
      saveBotStats(type, { ...defaultStats });
      saveBotLearning(type, PERSONALITY_PROFILES[type]);
    }

    updateBotStatsPanel();

    console.log("Todas as métricas dos bots foram zeradas.");
  }

  window.resetAllBotStats = resetAllBotStats;
  window.toggleBotDebug = function (enabled) {
    botDebugEnabled = typeof enabled === "boolean" ? enabled : !botDebugEnabled;
    return botDebugEnabled;
  };

  function updateBotStats(type, changes) {
    const stats = loadBotStats(type);

    for (const key in changes) {
      if (Object.prototype.hasOwnProperty.call(stats, key)) {
        stats[key] += changes[key];
      }
    }
    stats.pendingAttacks = Math.max(0, Number(stats.pendingAttacks) || 0);

    botStatsCache.set(type, stats);
    scheduleBotStatsSave(type);
  }

  function recordBotReward(bot, reward, statChanges = {}) {
    if (!bot || bot.isPlayer || !bot.learning || !Number.isFinite(reward)) {
      return;
    }

    bot.learning.reward += reward;
    updateBotStats(bot.type, {
      ...statChanges,
      totalReward: reward,
    });
  }

  function finishBotAttack(bot, successful) {
    if (!bot || bot.isPlayer || bot.currentAttackTargetId === null) {
      return;
    }

    if (successful) {
      updateBotStats(bot.type, {
        successes: 1,
        pendingAttacks: -1,
      });
    } else {
      updateBotStats(bot.type, {
        failures: 1,
        pendingAttacks: -1,
      });
    }

    const attackDuration = Math.max(0, elapsedTime - bot.attackStartedAt);
    const reward = successful
      ? 1.00
      : -0.10;
    recordBotReward(bot, reward);
    updateBotLearning(bot, successful);

    if (successful) {
      bot.lastFailedTargetId = null;
    } else {
      bot.lastFailedTargetId = bot.currentAttackTargetId;
      bot.lastFailedTargetAt = elapsedTime;
    }

    // Encerrar a perseguição
    bot.currentAttackTargetId = null;
    bot.attackStartedAt = 0;
    bot.attackLostAt = null;
    bot.attackMassAtStart = 0;
    bot.attackRisk = 0;
  }

  function createOwner(name, color, isPlayer, type = "player") {
    const x =
      selectedGameMode === "team-battle"
        ? type === "aggressive"
          ? randRange(250, WORLD_SIZE / 2 - 250)
          : randRange(WORLD_SIZE / 2 + 250, WORLD_SIZE - 250)
        : randRange(250, WORLD_SIZE - 250);
    const y = randRange(250, WORLD_SIZE - 250);
    const initialMass = isPlayer ? INITIAL_MASS : randRange(24, 65);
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
      aiDecisionInterval: randRange(0.18, 0.35),
      personality: isPlayer ? null : (() => {
        const shared = getBotPolicy(type);
        const individual = { ...shared };
        for (const key of ["aggression", "riskTolerance", "patience", "curiosity", "precision", "impulsivity"]) {
          individual[key] = clamp(
            individual[key] + randRange(-0.04, 0.04),
            getBotAttributeMinimum(type, key),
            1,
          );
        }
        return individual;
      })(),
      memory: isPlayer ? null : {
        previousAction: null,
        previousTargetId: null,
        actionScore: 0,
        reason: "initial",
        threatId: null,
        targetDistance: Infinity,
        visited: [],
        direction: { x: 1, y: 0 },
        cellPositions: new WeakMap(),
      },

      // Controle de tentativas de ataque
      currentAttackTargetId: null,
      attackStartedAt: 0,
      attackLostAt: null,
      lastFailedTargetId: null,
      lastFailedTargetAt: -Infinity,
      lastBotSplitAt: -Infinity,
      attackMassAtStart: initialMass,
      attackRewardAtStart: 0,
      attackRisk: 0,
      nextSurvivalRewardAt: elapsedTime + 10,

      // Memória e aprendizado da IA
      learning: {
        reward: 0,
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
    foodRevision++;
  }

  function getMaxFoodCount() {
    const worldArea = WORLD_SIZE * WORLD_SIZE;

    return Math.floor((worldArea / FOOD_AREA_SIZE) * FOOD_PER_AREA);
  }

  function spawnVirus(x = null, y = null, vx = 0, vy = 0) {
    const radius = massToRadius(VIRUS_MASS);
    const hasRequestedPosition = Number.isFinite(x) && Number.isFinite(y);
    const isSafePosition = (candidateX, candidateY) => {
      for (let i = 0; i < owners.length; i++) {
        const owner = owners[i];
        if (!owner.alive) continue;
        for (let j = 0; j < owner.cells.length; j++) {
          const cell = owner.cells[j];
          if (Math.hypot(candidateX - cell.x, candidateY - cell.y) < radius + cell.radius + 24) {
            return false;
          }
        }
      }
      for (let i = 0; i < viruses.length; i++) {
        const other = viruses[i];
        if (Math.hypot(candidateX - other.x, candidateY - other.y) < radius + other.radius + 24) {
          return false;
        }
      }
      return true;
    };

    let spawnX = hasRequestedPosition
      ? clamp(x, radius, WORLD_SIZE - radius)
      : randRange(100, WORLD_SIZE - 100);
    let spawnY = hasRequestedPosition
      ? clamp(y, radius, WORLD_SIZE - radius)
      : randRange(100, WORLD_SIZE - 100);

    if (!isSafePosition(spawnX, spawnY)) {
      let foundSafePosition = false;
      for (let attempt = 0; attempt < 80; attempt++) {
        if (hasRequestedPosition) {
          const angle = (attempt * 2.399963229728653) % (Math.PI * 2);
          const distance = 60 + Math.floor(attempt / 8) * 70;
          spawnX = clamp(x + Math.cos(angle) * distance, radius, WORLD_SIZE - radius);
          spawnY = clamp(y + Math.sin(angle) * distance, radius, WORLD_SIZE - radius);
        } else {
          spawnX = randRange(100, WORLD_SIZE - 100);
          spawnY = randRange(100, WORLD_SIZE - 100);
        }
        if (isSafePosition(spawnX, spawnY)) {
          foundSafePosition = true;
          break;
        }
      }

      if (!foundSafePosition) {
        let bestClearance = -Infinity;
        const divisions = 20;
        for (let gridX = 0; gridX < divisions; gridX++) {
          for (let gridY = 0; gridY < divisions; gridY++) {
            const candidateX = radius + (WORLD_SIZE - radius * 2) * (gridX + 0.5) / divisions;
            const candidateY = radius + (WORLD_SIZE - radius * 2) * (gridY + 0.5) / divisions;
            let clearance = Infinity;
            for (let i = 0; i < owners.length; i++) {
              const owner = owners[i];
              if (!owner.alive) continue;
              for (let j = 0; j < owner.cells.length; j++) {
                const cell = owner.cells[j];
                clearance = Math.min(
                  clearance,
                  Math.hypot(candidateX - cell.x, candidateY - cell.y) - radius - cell.radius,
                );
              }
            }
            for (let i = 0; i < viruses.length; i++) {
              const other = viruses[i];
              clearance = Math.min(
                clearance,
                Math.hypot(candidateX - other.x, candidateY - other.y) - radius - other.radius,
              );
            }
            if (clearance > bestClearance) {
              bestClearance = clearance;
              spawnX = candidateX;
              spawnY = candidateY;
            }
          }
        }
      }
    }

    if (!isSafePosition(spawnX, spawnY)) return false;

    viruses.push({
      x: spawnX,
      y: spawnY,
      vx,
      vy,
      mass: VIRUS_MASS,
      radius,
      feedCount: 0,
    });
  }

  function resetWorld() {
    owners = [];
    food = [];
    foodRevision++;
    foodClusterGrid = null;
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

    if (
      selectedGameMode !== "spectator" &&
      selectedGameMode !== "team-battle"
    ) {
      const playerName = playerNameInput.value.trim() || "Jogador";

      player = createOwner(playerName, selectedColor, true, "player");

      owners.push(player);
    }

    const botCount = selectedGameMode === "team-battle" ? 10 : BOT_COUNT;

    for (let i = 0; i < botCount; i++) {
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
  function splitOwner(owner, targetX, targetY, targetCell = null) {
    if (owner.splitCooldown > 0 || owner.cells.length >= MAX_CELLS_PER_OWNER)
      return false;

    const totalMass = getOwnerTotalMass(owner);
    const mergeDelay = calculateMergeDelay(totalMass);

    const newCells = [];
    let didSplit = false;

    for (let i = 0; i < owner.cells.length; i++) {
      const cell = owner.cells[i];
      if (targetCell && cell !== targetCell) continue;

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
    return didSplit;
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
    let bestScore = -Infinity;
    const isEscaping = targetX !== null && targetY !== null;
    const dirX = isEscaping ? targetX - center.x : 0;
    const dirY = isEscaping ? targetY - center.y : 0;
    const dirMag = Math.hypot(dirX, dirY) || 1;
    const clusterCellSize = 110;

    if (foodClusterGridRevision !== foodRevision) {
      foodClusterGrid = new Map();
      for (let i = 0; i < food.length; i++) {
        const item = food[i];
        const bucketX = Math.floor(item.x / clusterCellSize);
        const bucketY = Math.floor(item.y / clusterCellSize);
        const key = `${bucketX},${bucketY}`;
        let bucket = foodClusterGrid.get(key);
        if (!bucket) {
          bucket = [];
          foodClusterGrid.set(key, bucket);
        }
        bucket.push(item);
      }
      foodClusterGridRevision = foodRevision;
    }

    for (let i = 0; i < food.length; i++) {
      const f = food[i];
      const dx = f.x - center.x;
      const dy = f.y - center.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 900) continue;

      let clusterReward = 0;
      let nearby = 0;
      const bucketX = Math.floor(f.x / clusterCellSize);
      const bucketY = Math.floor(f.y / clusterCellSize);
      for (let x = bucketX - 1; x <= bucketX + 1 && nearby < 12; x++) {
        for (let y = bucketY - 1; y <= bucketY + 1 && nearby < 12; y++) {
          const bucket = foodClusterGrid.get(`${x},${y}`);
          if (!bucket) continue;
          for (let j = 0; j < bucket.length && nearby < 12; j++) {
            const other = bucket[j];
            if (Math.hypot(other.x - f.x, other.y - f.y) < 110) {
              clusterReward += other.mass;
              nearby++;
            }
          }
        }
      }

      let routePenalty = 0;
      if (isEscaping) {
        const forward = (dx * dirX + dy * dirY) / dirMag;
        const lateral = Math.abs(dx * (-dirY / dirMag) + dy * (dirX / dirMag));
        if (forward < -20 || forward > 650 || lateral > 180) continue;
        routePenalty = lateral * 0.15;
      }

      const score = f.mass * 0.35 + clusterReward * 0.08 - distance * 0.002 - routePenalty;
      if (score > bestScore) {
        bestScore = score;
        bestFood = f;
      }
    }
    return bestFood;
  }

  function evaluateAttackTarget(
    bot,
    ownerId = null,
    globalThreatDistance = Infinity,
  ) {
    let bestTarget = null;
    let bestScore = -Infinity;

    const { aggression, riskTolerance } = getBotPolicy(bot.type);

    for (let i = 0; i < owners.length; i++) {
      const enemy = owners[i];

      if (enemy.id === bot.id || !enemy.alive) continue;
      if (ownerId !== null && enemy.id !== ownerId) continue;
      if (selectedGameMode === "team-battle" && enemy.type === bot.type) {
        continue;
      }
      if (
        enemy.id === bot.lastFailedTargetId &&
        elapsedTime - bot.lastFailedTargetAt < ATTACK_RETRY_COOLDOWN
      ) {
        continue;
      }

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

      const threatDistance = Math.min(enemyThreatDist, globalThreatDistance);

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
          if (threatDistance < 180) continue;

          const distancePenalty = distance / 600;
          const safetyMargin = clamp(
            myCell.mass / (enemyCell.mass * EAT_MASS_RATIO) - 1,
            0,
            1,
          );

          const riskPenalty =
            threatDistance < 700 ? ((700 - threatDistance) / 700) * 5 : 0;
          const riskExposure =
            threatDistance === Infinity
              ? 0
              : clamp((700 - threatDistance) / 700, 0, 1);

          let score;

          if (bot.type === "strategic") {
            // Estratégicos priorizam alvos próximos com boa margem de segurança.
            score =
              safetyMargin * 4 +
              Math.log1p(enemyCell.mass) * 0.25 -
              distancePenalty * 1.35 -
              riskPenalty * (1 - riskTolerance) * 1.2;
          } else if (bot.type === "aggressive") {
            // Agressivos valorizam presas maiores, mas ainda consideram o risco.
            score =
              Math.log1p(enemyCell.mass) * (0.7 + aggression * 0.4) +
              safetyMargin * 2 -
              distancePenalty -
              riskPenalty * (1 - riskTolerance) * 1.1;
          } else {
            continue;
          }

          if (score <= 0) continue;

          if (score > bestScore) {
            bestScore = score;

            bestTarget = {
              cell: enemyCell,
              myCell: myCell,
              owner: enemy,
              distance: distance,
              score: score,
              threatDistance: threatDistance,
              riskExposure: riskExposure,
            };
          }
        }
      }
    }

    return bestTarget;
  }

  function updateBotLearning(bot, successful) {
    const policy = getBotPolicy(bot.type);
    const rewardChange = bot.learning.reward - bot.attackRewardAtStart;
    const rewardSignal = clamp(rewardChange, -1, 1);
    const learningRate = 0.012;
    const riskFloor = getBotAttributeMinimum(bot.type, "riskTolerance");
    const experiencedRisk = clamp(bot.attackRisk, 0, 1);

    if (successful) {
      policy.aggression = clamp(
        policy.aggression + learningRate * rewardSignal * 0.8,
        getBotAttributeMinimum(bot.type, "aggression"),
        1,
      );
      policy.precision = clamp(policy.precision + learningRate * 0.6, 0.1, 1);
      policy.riskTolerance = clamp(
        policy.riskTolerance + 0.006 * experiencedRisk,
        riskFloor,
        1,
      );
    } else {
      // A failed chase without meaningful danger should not teach the bot to avoid all risk.
      policy.riskTolerance = clamp(
        policy.riskTolerance - 0.003 * experiencedRisk,
        riskFloor,
        1,
      );
      policy.aggression = clamp(
        policy.aggression - learningRate * 0.35,
        getBotAttributeMinimum(bot.type, "aggression"),
        1,
      );
    }

    saveBotLearning(bot.type, policy);
    if (bot.personality) {
      for (const key of ["aggression", "riskTolerance", "patience", "curiosity", "precision", "impulsivity"]) {
        bot.personality[key] = clamp((bot.personality[key] + policy[key]) * 0.5, 0.1, 1);
      }
    }
  }

  let aiWorldSnapshot = null;
  let aiSnapshotTime = -Infinity;

  function getAiWorldSnapshot() {
    if (aiWorldSnapshot && elapsedTime - aiSnapshotTime < 0.1) return aiWorldSnapshot;
    aiSnapshotTime = elapsedTime;
    aiWorldSnapshot = {
      cells: owners,
      foods: food,
      viruses,
      width: WORLD_SIZE,
      height: WORLD_SIZE,
      timestamp: elapsedTime,
    };
    return aiWorldSnapshot;
  }

  function estimateBotCellVelocity(bot, cell) {
    if (!bot.memory || !bot.memory.cellPositions) return { x: 0, y: 0 };
    const previous = bot.memory.cellPositions.get(cell);
    bot.memory.cellPositions.set(cell, { x: cell.x, y: cell.y, time: elapsedTime });
    if (!previous) return { x: 0, y: 0 };
    const dt = Math.max(0.08, elapsedTime - previous.time);
    return {
      x: clamp((cell.x - previous.x) / dt, -900, 900),
      y: clamp((cell.y - previous.y) / dt, -900, 900),
    };
  }

  function predictWorldPosition(position, velocity, time, radius) {
    const horizon = clamp(time, 0, 1.5);
    return {
      x: clamp(position.x + velocity.x * horizon, radius, WORLD_SIZE - radius),
      y: clamp(position.y + velocity.y * horizon, radius, WORLD_SIZE - radius),
    };
  }

  function getBotMovementDirection(owner, cell, directionX, directionY, speed) {
    const canExplodeOnVirus =
      Math.min(
        VIRUS_MAX_SPLIT,
        Math.floor(cell.mass / MIN_SPLIT_MASS),
        MAX_CELLS_PER_OWNER - owner.cells.length + 1,
      ) >= 2;
    if (!canExplodeOnVirus || viruses.length === 0) {
      return { x: directionX, y: directionY, avoidingVirus: false };
    }

    const lookAhead = Math.max(cell.radius * 2.5, speed * 0.8);
    const routeDuration = lookAhead / Math.max(1, speed);
    const impulseDamping = Math.pow(0.05, routeDuration);
    const impulseScale = (1 - impulseDamping) / -Math.log(0.05);
    const impulseX = cell.vx * impulseScale;
    const impulseY = cell.vy * impulseScale;
    const candidates = [
      [directionX, directionY],
      [0.866 * directionX - 0.5 * directionY, 0.5 * directionX + 0.866 * directionY],
      [0.866 * directionX + 0.5 * directionY, -0.5 * directionX + 0.866 * directionY],
      [0.707 * directionX - 0.707 * directionY, 0.707 * directionX + 0.707 * directionY],
      [0.707 * directionX + 0.707 * directionY, -0.707 * directionX + 0.707 * directionY],
      [-directionY, directionX],
      [directionY, -directionX],
      [-directionX, -directionY],
    ];
    let fallback = candidates[0];
    let fallbackScore = -Infinity;

    for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
      const candidate = candidates[candidateIndex];
      const endX = cell.x + candidate[0] * lookAhead + impulseX;
      const endY = cell.y + candidate[1] * lookAhead + impulseY;
      let safe = true;
      let pathScore = candidate[0] * directionX + candidate[1] * directionY;

      for (let virusIndex = 0; virusIndex < viruses.length; virusIndex++) {
        const virus = viruses[virusIndex];
        const dx = endX - cell.x;
        const dy = endY - cell.y;
        const pathLengthSquared = dx * dx + dy * dy;
        const projection = pathLengthSquared > 0
          ? clamp(((virus.x - cell.x) * dx + (virus.y - cell.y) * dy) / pathLengthSquared, 0, 1)
          : 0;
        const closestX = cell.x + dx * projection;
        const closestY = cell.y + dy * projection;
        const closestDistance = Math.hypot(virus.x - closestX, virus.y - closestY);
        const currentDistance = Math.hypot(virus.x - cell.x, virus.y - cell.y);
        const collisionDistance = cell.radius + virus.radius;
        const clearance = collisionDistance + Math.max(45, cell.radius * 0.6);

        if (currentDistance < clearance) {
          const endDistance = Math.hypot(virus.x - endX, virus.y - endY);
          const escapeProgress = endDistance - currentDistance;
          pathScore += escapeProgress / clearance;
          if (escapeProgress < -1) safe = false;
        } else if (closestDistance < clearance) {
          pathScore += (closestDistance - clearance) / clearance;
          safe = false;
        } else {
          pathScore += Math.min(1, (closestDistance - clearance) / clearance) * 0.1;
        }
      }

      if (pathScore > fallbackScore) {
        fallbackScore = pathScore;
        fallback = candidate;
      }
      if (safe) {
        return {
          x: candidate[0],
          y: candidate[1],
          avoidingVirus: candidateIndex > 0,
        };
      }
    }

    return { x: fallback[0], y: fallback[1], avoidingVirus: true };
  }

  function updateBotAI(bot, dt) {
    if (
      bot.currentAttackTargetId !== null &&
      elapsedTime - bot.attackStartedAt >= MAX_ATTACK_DURATION
    ) {
      finishBotAttack(bot, false);
      bot.aiTimer = 0;
    }

    bot.aiTimer -= dt;
    if (bot.aiTimer > 0) return;
    const p = bot.personality || getBotPolicy(bot.type);
    bot.aiDecisionInterval = randRange(
      0.18 + (1 - p.impulsivity) * 0.12,
      0.35 + (1 - p.impulsivity) * 0.08,
    );
    bot.aiTimer = bot.aiDecisionInterval;

    if (elapsedTime >= bot.nextSurvivalRewardAt) {
      recordBotReward(bot, 0.05);
      bot.nextSurvivalRewardAt = elapsedTime + 10;
    }

    const snapshot = getAiWorldSnapshot();
    if (!bot.cells.length) return;
    const center = getOwnerCenter(bot);
    const myLargest = bot.cells.reduce((max, c) => c.mass > max.mass ? c : max, bot.cells[0]);

    let mostRelevantThreat = null;
    let fleeX = 0;
    let fleeY = 0;
    let threatSeverity = 0;

    for (let i = 0; i < snapshot.cells.length; i++) {
      const enemy = snapshot.cells[i];
      if (enemy.id === bot.id || !enemy.alive) continue;
      if (selectedGameMode === "team-battle" && enemy.type === bot.type) continue;
      for (let j = 0; j < enemy.cells.length; j++) {
        const enemyCell = enemy.cells[j];
        for (let k = 0; k < bot.cells.length; k++) {
          const myCell = bot.cells[k];
          if (enemyCell.mass <= myCell.mass * EAT_MASS_RATIO) continue;
          const centerDistance = Math.hypot(enemyCell.x - myCell.x, enemyCell.y - myCell.y);
          const edgeDistance = centerDistance - enemyCell.radius - myCell.radius;
          const scaleDistance = Math.max(180, enemyCell.radius * 3.5);
          if (edgeDistance > scaleDistance) continue;

          const dx = myCell.x - enemyCell.x;
          const dy = myCell.y - enemyCell.y;
          const mag = Math.hypot(dx, dy) || 1;
          const proximity = clamp(1 - edgeDistance / scaleDistance, 0, 1);
          const massPressure = clamp(enemyCell.mass / (myCell.mass * EAT_MASS_RATIO) - 1, 0, 2);
          const severity = proximity * (0.7 + massPressure * 0.15);
          fleeX += (dx / mag) * severity;
          fleeY += (dy / mag) * severity;
          threatSeverity = Math.max(threatSeverity, severity);
          if (!mostRelevantThreat || severity > mostRelevantThreat.severity) {
            mostRelevantThreat = { cell: enemyCell, owner: enemy, edgeDistance, severity };
          }
        }
      }
    }

    const borderX = Math.min(myLargest.x, WORLD_SIZE - myLargest.x);
    const borderY = Math.min(myLargest.y, WORLD_SIZE - myLargest.y);
    const borderRange = myLargest.radius * 2;
    const borderPressure = clamp(
      1 - Math.min(borderX, borderY) / borderRange,
      0,
      1,
    );
    if (borderX < borderRange) {
      fleeX += (myLargest.x < WORLD_SIZE * 0.5 ? 1 : -1) *
        clamp(1 - borderX / borderRange, 0, 1);
    }
    if (borderY < borderRange) {
      fleeY += (myLargest.y < WORLD_SIZE * 0.5 ? 1 : -1) *
        clamp(1 - borderY / borderRange, 0, 1);
    }
    threatSeverity = Math.max(threatSeverity, borderPressure);

    let bestPrey = null;
    let preyScore = 0;
    for (let i = 0; i < snapshot.cells.length; i++) {
      const enemy = snapshot.cells[i];
      if (enemy.id === bot.id || !enemy.alive) continue;
      if (selectedGameMode === "team-battle" && enemy.type === bot.type) continue;
      if (enemy.id === bot.lastFailedTargetId && elapsedTime - bot.lastFailedTargetAt < ATTACK_RETRY_COOLDOWN) continue;
      for (let j = 0; j < enemy.cells.length; j++) {
        const prey = enemy.cells[j];
        for (let k = 0; k < bot.cells.length; k++) {
          const myCell = bot.cells[k];
          if (myCell.mass <= prey.mass * EAT_MASS_RATIO) continue;
          const centerDistance = Math.hypot(prey.x - myCell.x, prey.y - myCell.y);
          const edgeDistance = centerDistance - myCell.radius - prey.radius;
          if (edgeDistance > 1750) continue;

          const velocity = estimateBotCellVelocity(enemy, prey);
          const interceptTime = clamp(edgeDistance / Math.max(90, radiusToSpeed(myCell.radius)), 0.2, 1.5);
          const predicted = predictWorldPosition(prey, velocity, interceptTime, prey.radius);
          const predictedDistance = Math.hypot(predicted.x - myCell.x, predicted.y - myCell.y);

          const thirdPartyRisk = mostRelevantThreat
            ? clamp(1 - mostRelevantThreat.edgeDistance / Math.max(300, myCell.radius * 6), 0, 1)
            : 0;
          const safety = clamp(myCell.mass / (prey.mass * EAT_MASS_RATIO) - 1, 0, 1);
          const captureUrgency = clamp(1 - edgeDistance / 650, 0, 1);
          const score =
            (bot.type === "aggressive" ? Math.log1p(prey.mass) * 0.65 : safety * 3.2) -
            predictedDistance / 900 -
            thirdPartyRisk * (1 - p.riskTolerance) * 2 +
            p.precision * 0.3 +
            captureUrgency * 1.5;
          if (score > preyScore) {
            preyScore = score;
            bestPrey = { owner: enemy, cell: prey, myCell, edgeDistance, predicted, score, thirdPartyRisk };
          }
        }
      }
    }

    const fleeScore = clamp(threatSeverity * (0.65 + p.riskTolerance * 0.35), 0, 1);
    const chaseScore = clamp((preyScore + 1) * 0.5 * p.aggression * (1 - threatSeverity * 0.85), 0, 1);
    const bestFood = findBestFood(center);
    const foodOpportunity = bestFood
      ? clamp(1 - Math.hypot(bestFood.x - center.x, bestFood.y - center.y) / 900, 0.1, 1)
      : 0;
    const eatScore = clamp(foodOpportunity * (1 - threatSeverity) * (0.55 + p.precision * 0.45), 0, 1);
    const exploreScore = clamp(p.curiosity * (1 - threatSeverity) * (1 - foodOpportunity * 0.35), 0, 1);

    const scores = { flee: fleeScore, chase: chaseScore, eat: eatScore, explore: exploreScore };
    let selectedAction = "explore";
    let selectedScore = 0;
    for (const action of ["flee", "chase", "eat", "explore"]) {
      if (scores[action] > selectedScore) {
        selectedScore = scores[action];
        selectedAction = action;
      }
    }

    const criticalFlee = threatSeverity > (bot.type === "strategic" ? 0.38 : 0.48);
    const closePrey =
      bestPrey &&
      bestPrey.edgeDistance <= Math.max(360, bestPrey.myCell.radius * 4.5) &&
      bestPrey.myCell.mass >=
        bestPrey.cell.mass * EAT_MASS_RATIO *
          (bot.type === "strategic" ? 1.12 : 1.04) &&
      bestPrey.thirdPartyRisk < 0.65;
    const nearbySafePrey =
      bot.type === "strategic" &&
      bestPrey &&
      bestPrey.edgeDistance <= Math.max(500, bestPrey.myCell.radius * 6) &&
      bestPrey.myCell.mass >= bestPrey.cell.mass * EAT_MASS_RATIO * 1.12 &&
      bestPrey.thirdPartyRisk < 0.65;
    if ((bot.type === "aggressive" && bestPrey) || closePrey || nearbySafePrey) {
      if (criticalFlee) {
        selectedAction = "flee";
      } else {
        selectedAction = "chase";
        selectedScore = Math.max(
          chaseScore,
          bot.type === "aggressive" ? 0.55 + p.aggression * 0.25 : 0.62,
        );
      }
    }
    if (criticalFlee || (borderPressure > 0.35 && selectedAction !== "chase")) {
      selectedAction = "flee";
    }

    const targetValid = bot.memory.previousAction === selectedAction &&
      (selectedAction !== "chase" || !bot.currentAttackTargetId ||
        bot.currentAttackTargetId === bot.memory.previousTargetId);
    const margin = 0.10 + (1 - p.patience) * 0.10;
    if (targetValid && bot.memory.actionScore > selectedScore + margin && !criticalFlee) {
      selectedAction = bot.memory.previousAction;
      selectedScore = bot.memory.actionScore;
    }

    bot.memory.actionScore = selectedScore;
    bot.memory.previousAction = selectedAction;
    bot.memory.threatId = mostRelevantThreat ? mostRelevantThreat.owner.id : null;
    bot.memory.targetDistance = bestPrey ? bestPrey.edgeDistance : (bestFood ? Math.hypot(bestFood.x - center.x, bestFood.y - center.y) : Infinity);

    if (
      selectedAction === "flee" &&
      (mostRelevantThreat || borderPressure > 0.35)
    ) {
      const mag = Math.hypot(fleeX, fleeY) || 1;
      let dirX = fleeX / mag;
      let dirY = fleeY / mag;
      const borderAvoidance = myLargest.radius * 3;
      if (myLargest.x < borderAvoidance) dirX += 1;
      if (myLargest.x > WORLD_SIZE - borderAvoidance) dirX -= 1;
      if (myLargest.y < borderAvoidance) dirY += 1;
      if (myLargest.y > WORLD_SIZE - borderAvoidance) dirY -= 1;
      const mag2 = Math.hypot(dirX, dirY) || 1;
      dirX /= mag2;
      dirY /= mag2;
      const desiredX = myLargest.x + dirX * Math.max(260, myLargest.radius * 5);
      const desiredY = myLargest.y + dirY * Math.max(260, myLargest.radius * 5);
      bot.targetX = clamp(desiredX, myLargest.radius, WORLD_SIZE - myLargest.radius);
      bot.targetY = clamp(desiredY, myLargest.radius, WORLD_SIZE - myLargest.radius);
      bot.memory.reason = mostRelevantThreat ? "threat" : "border";
      return;
    }

    if (selectedAction === "chase" && bestPrey) {
      if (bot.currentAttackTargetId !== bestPrey.owner.id) {
        if (bot.currentAttackTargetId !== null) finishBotAttack(bot, false);
        bot.currentAttackTargetId = bestPrey.owner.id;
        bot.attackStartedAt = elapsedTime;
        bot.attackLostAt = null;
        bot.attackMassAtStart = getOwnerTotalMass(bot);
        bot.attackRewardAtStart = bot.learning.reward;
        bot.attackRisk = bestPrey.thirdPartyRisk;
        bot.memory.previousTargetId = bestPrey.owner.id;
        updateBotStats(bot.type, { attacks: 1, pendingAttacks: 1 });
      }
      bot.attackLostAt = null;
      bot.targetX = bestPrey.predicted.x;
      bot.targetY = bestPrey.predicted.y;
      bot.memory.reason = "edible prey";

      const attackingCell = bestPrey.myCell;
      const prey = bestPrey.cell;
      const splitMargin = (bot.type === "strategic" ? 1.3 : 1.05) + (1 - p.riskTolerance) * 0.2;
      const halfMass = attackingCell.mass / 2;
      const canSplitKill = halfMass >= MIN_SPLIT_MASS && halfMass > prey.mass * EAT_MASS_RATIO * splitMargin;
      const distanceForSplit = bestPrey.edgeDistance;
      const safeFromThreat = !mostRelevantThreat || mostRelevantThreat.edgeDistance > attackingCell.radius * 4;
      const splitRange = attackingCell.radius * (bot.type === "aggressive" ? 4 : 3.5);
      const inRange = distanceForSplit > 0 && distanceForSplit < splitRange;
      if (
        canSplitKill &&
        inRange &&
        safeFromThreat &&
        bot.cells.length < MAX_CELLS_PER_OWNER &&
        elapsedTime - bot.lastBotSplitAt >= (bot.type === "aggressive" ? 0.7 : 1.0)
      ) {
        if (splitOwner(bot, bestPrey.predicted.x, bestPrey.predicted.y, attackingCell)) {
          bot.lastBotSplitAt = elapsedTime;
        }
      }
      return;
    }

    if (bot.currentAttackTargetId !== null) {
      if (bot.attackLostAt === null) bot.attackLostAt = elapsedTime;
      if (elapsedTime - bot.attackLostAt >= ATTACK_LOST_TIMEOUT) finishBotAttack(bot, false);
    }

    if (selectedAction === "eat" && bestFood) {
      bot.targetX = bestFood.x;
      bot.targetY = bestFood.y;
      bot.memory.reason = "food";
    } else {
      const visited = bot.memory.visited;
      visited.push({ x: center.x, y: center.y, time: elapsedTime });
      if (visited.length > 12) visited.shift();
      let angle = randRange(-Math.PI, Math.PI);
      let desiredX = clamp(center.x + Math.cos(angle) * 700, 120, WORLD_SIZE - 120);
      let desiredY = clamp(center.y + Math.sin(angle) * 700, 120, WORLD_SIZE - 120);
      let bestVisitScore = -Infinity;
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidateAngle = randRange(-Math.PI, Math.PI);
        const cx = clamp(center.x + Math.cos(candidateAngle) * 700, 120, WORLD_SIZE - 120);
        const cy = clamp(center.y + Math.sin(candidateAngle) * 700, 120, WORLD_SIZE - 120);
        let visits = 0;
        for (let v = 0; v < visited.length; v++) {
          if (elapsedTime - visited[v].time < 25 && Math.hypot(cx - visited[v].x, cy - visited[v].y) < 500) visits++;
        }
        const score = -visits * 12 + randRange(0, 8);
        if (score > bestVisitScore) {
          bestVisitScore = score;
          desiredX = cx;
          desiredY = cy;
        }
      }
      bot.targetX = desiredX;
      bot.targetY = desiredY;
      bot.memory.reason = "exploration";
    }

    // Estratégica ejeção: usar W apenas perto de vírus, com massa suficiente e cooldown longo.
    if (
      bot.ejectCooldown <= 0 &&
      elapsedTime - (bot.lastStrategicEjectAt || -Infinity) > 8 &&
      getOwnerTotalMass(bot) >= MIN_EJECT_MASS * 2 &&
      snapshot.viruses
    ) {
      for (let i = 0; i < snapshot.viruses.length; i++) {
        const virus = snapshot.viruses[i];
        const distance = Math.hypot(virus.x - center.x, virus.y - center.y);
        if (distance < myLargest.radius * 3.5) {
          ejectMass(bot, virus.x - myLargest.x, virus.y - myLargest.y);
          bot.lastStrategicEjectAt = elapsedTime;
          break;
        }
      }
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
          let moveX = dx / dist;
          let moveY = dy / dist;
          if (!owner.isPlayer && owner.memory) {
            const action = owner.memory.previousAction;
            const smooth = action === "chase" ? 0.18 : action === "flee" ? 0.42 : 0.72;
            const noise = owner.memory.previousAction === "eat" ? 0.04 : 0.015;
            const forwardProgress =
              owner.memory.direction.x * (dx / dist) +
              owner.memory.direction.y * (dy / dist);
            moveX = owner.memory.direction.x * smooth + moveX * (1 - smooth) + randRange(-noise, noise);
            moveY = owner.memory.direction.y * smooth + moveY * (1 - smooth) + randRange(-noise, noise);
            const moveMag = Math.hypot(moveX, moveY) || 1;
            moveX /= moveMag;
            moveY /= moveMag;
            if (action === "chase" && forwardProgress < 0.35) {
              moveX = dx / dist;
              moveY = dy / dist;
            }
            const safeDirection = getBotMovementDirection(owner, cell, moveX, moveY, speed);
            moveX = safeDirection.x;
            moveY = safeDirection.y;
            owner.memory.direction.x = moveX;
            owner.memory.direction.y = moveY;
            if (safeDirection.avoidingVirus) {
              owner.memory.reason = "virus avoidance";
            }
          }

          cell.x += moveX * movement;
          cell.y += moveY * movement;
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
              if (!owner.isPlayer && owner.learning) {
                recordBotReward(owner, -0.15);
              }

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
            if (!owner.isPlayer) {
              recordBotReward(owner, 0.02, { massGained: f.mass });
            }
            food.splice(k, 1);
            foodRevision++;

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
            if (!owner.isPlayer) {
              recordBotReward(owner, 0.02, { massGained: p.mass });
            }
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
        if (
          selectedGameMode === "team-battle" &&
          !o1.isPlayer &&
          !o2.isPlayer &&
          o1.type === o2.type
        ) {
          continue;
        }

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
                const confirmedAttack = o1.currentAttackTargetId === o2.id;
                recordBotReward(o1, confirmedAttack ? 0 : 1.00, {
                  massGained: c2.mass,
                });
                if (confirmedAttack) {
                  finishBotAttack(o1, true);
                }
              }

              if (!o2.isPlayer && o2.learning) {
                recordBotReward(o2, -0.15, { massLost: c2.mass });
              }

              c1.mass += c2.mass;
              c1.radius = massToRadius(c1.mass);
              o2.cells.splice(b, 1);
            }
          }
        }

        if (o2.cells.length === 0) {
          // Registrar morte do bot eliminado
          if (!o2.isPlayer && o2.learning) {
            if (o2.currentAttackTargetId !== null) {
              finishBotAttack(o2, false);
            }
            recordBotReward(o2, -1.00, { deaths: 1 });

            // Encerrar eventual perseguição do bot eliminado
            o2.currentAttackTargetId = null;
            o2.attackStartedAt = 0;
            o2.attackLostAt = null;
          }

          o2.alive = false;

          if (
            !o2.isPlayer &&
            (selectedGameMode === "normal" ||
              selectedGameMode === "spectator" ||
              selectedGameMode === "team-battle")
          ) {
            // Reaparecer bot para manter a arena ativa
            const name =
              BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
            const type =
              selectedGameMode === "team-battle"
                ? o2.type
                : BOT_TYPES[Math.floor(Math.random() * BOT_TYPES.length)];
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

    if (
      selectedGameMode === "spectator" ||
      selectedGameMode === "team-battle"
    ) {
      const targetBot = getLargestAliveBot();

      if (targetBot) {
        const center = getOwnerCenter(targetBot);
        const totalMass = center.totalMass;

        if (totalMass > bestScore) {
          bestScore = totalMass;
        }

        camera.x = WORLD_SIZE / 2; // (center.x - camera.x) * clamp(dt * 5, 0, 1);
        camera.y = WORLD_SIZE / 2; // (center.y - camera.y) * clamp(dt * 5, 0, 1);

        const zoomFactor =
          selectedGameMode === "team-battle"
            ? Math.min(canvas.width, canvas.height) / WORLD_SIZE
            : 1 / Math.pow(Math.max(1, totalMass / 38), 0.28);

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
      const success = Number(stats.successes ?? stats.successfulAttacks) || 0;
      const failed = Number(stats.failures ?? stats.failedAttacks) || 0;

      const pending = Math.max(0, Number(stats.pendingAttacks) || attacks - success - failed);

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

      setValue("Reward", numberFormat.format(stats.totalReward ?? stats.reward ?? 0));

      // Atualizar aprendizado da IA
      const learning = getBotPolicy(type);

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
      updateLearning("Patience", learning.patience);
      updateLearning("Curiosity", learning.curiosity);
      updateLearning("Precision", learning.precision);
      updateLearning("Impulsivity", learning.impulsivity);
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
        color: o.color,
        bornAt: o.bornAt,
      }))
      .sort((a, b) => b.mass - a.mass)
      .slice(0, 10);

    leaderboardList.replaceChildren();
    for (const entry of ranking) {
      const item = document.createElement("li");
      item.style.color = entry.color;
      if (entry.isPlayer) item.classList.add("me");

      item.appendChild(
        document.createTextNode(`${entry.name} (${entry.mass})`),
      );

      if (!entry.isPlayer) {
        const survivalTime = document.createElement("small");
        survivalTime.textContent = formatTime(elapsedTime - entry.bornAt);
        item.appendChild(document.createTextNode(" "));
        item.appendChild(survivalTime);
      }

      leaderboardList.appendChild(item);
    }

    updateBotStatsPanel();
  }

  // ==================== RENDERIZAÇÃO ====================
  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0b1423";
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

    ctx.strokeStyle = "rgba(119, 151, 190, 0.09)";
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
    ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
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

    if (botDebugEnabled) {
      for (let i = 0; i < owners.length; i++) {
        const bot = owners[i];
        if (bot.isPlayer || !bot.alive || !bot.memory) continue;
        const center = getOwnerCenter(bot);
        ctx.strokeStyle = bot.type === "aggressive" ? "rgba(239,68,68,.9)" : "rgba(20,184,166,.9)";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(bot.targetX, bot.targetY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(bot.targetX, bot.targetY, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = "12px sans-serif";
        ctx.fillStyle = "#111827";
        ctx.fillText(
          `${bot.memory.previousAction || "-"} ${bot.memory.actionScore.toFixed(2)} ${bot.memory.reason || ""}`,
          center.x + 8,
          center.y - 12,
        );
      }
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
    WORLD_SIZE =
      mode === "team-battle" ? TEAM_BATTLE_WORLD_SIZE : DEFAULT_WORLD_SIZE;
    camera.zoom = 1;
    camera.targetZoom = 1;
    camera.userZoom = 1;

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

  botStatsToggleBtn.addEventListener("click", () => {
    const collapsed = botStatsContent.classList.toggle("hidden");
    const label = collapsed ? "Expandir" : "Minimizar";

    botStatsToggleBtn.textContent = collapsed ? "+" : "-";
    botStatsToggleBtn.setAttribute(
      "aria-label",
      `${label} estatísticas dos bots`,
    );
    botStatsToggleBtn.setAttribute("title", `${label} estatísticas dos bots`);
    botStatsToggleBtn.setAttribute("aria-expanded", String(!collapsed));
  });

  botDebugToggleBtn.addEventListener("click", () => {
    botDebugEnabled = window.toggleBotDebug(!botDebugEnabled);
    botDebugToggleBtn.setAttribute("aria-pressed", String(botDebugEnabled));
  });

  resetBotStatsBtn.addEventListener("click", () => {
    if (window.confirm("Limpar o aprendizado e as estatísticas dos bots?")) {
      resetAllBotStats();
    }
  });

  controlsHelpBtn.addEventListener("click", () => {
    const expanded = helpToast.classList.toggle("hidden") === false;
    controlsHelpBtn.setAttribute("aria-expanded", String(expanded));
    hud.classList.toggle("help-open", expanded);
  });

  document.getElementById("btnTeamBattle").addEventListener("click", () => {
    startGame("team-battle");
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
