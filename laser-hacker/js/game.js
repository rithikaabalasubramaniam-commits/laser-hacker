// Laser Hacker - HTML5 Canvas Engine
// Objective: Route the laser beam into the Alarm Core to disable the alarm.

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const levelDisplay = document.getElementById("level-display");
const statusDisplay = document.getElementById("status-display");
const movesDisplay = document.getElementById("moves-display");
const scoreDisplay = document.getElementById("score-display");
const timerDisplay = document.getElementById("timer-display");
const levelTitle = document.getElementById("level-title");
const levelDesc = document.getElementById("level-desc");
const messageEl = document.getElementById("message");
const btnReset = document.getElementById("btn-reset");
const btnRestart = document.getElementById("btn-restart");
const btnSound = document.getElementById("btn-sound");
const btnNext = document.getElementById("btn-next");
const startScreen = document.getElementById("start-screen");
const btnStart = document.getElementById("btn-start");

if (btnSound) {
  btnSound.addEventListener("click", () => {
    const on = SoundManager.toggle();
    btnSound.textContent = on ? "Sound: ON" : "Sound: OFF";
  });
}

if (btnStart && startScreen) {
  btnStart.addEventListener("click", () => {
    startScreen.classList.add("hidden");
    lastFrameTime = performance.now();
    SoundManager.startMusic();
  });
}

const CELL_SIZE = 72;
const WALL_PAD = 18; // Outer security room wall thickness

const LEVELS = [
  {
    name: "Level 1 (Training): Basic Redirection",
    desc: "No time pressure! Click the glowing mirror to rotate it and redirect the laser straight into the Alarm Core.",
    isTraining: true,
    rows: 5,
    cols: 6,
    playerStart: { r: 4, c: 0 },
    emitter: { r: 1, c: 0, dir: "R" },
    alarm: { r: 4, c: 3 },
    walls: [
      { r: 1, c: 5 }
    ],
    sensors: [],
    securityLasers: [],
    mirrors: [
      // Start as "/" (bounces UP). One click turns it to "\" (bounces DOWN into the Alarm Core).
      { r: 1, c: 3, type: "/" }
    ]
  },
  {
    name: "Level 2: Perimeter Breach",
    desc: "Beat the clock! Dodge the moving security blocker and redirect the laser around obstacles to disable the alarm.",
    theme: "vault",
    timeLimit: 45, // seconds
    rows: 6,
    cols: 7,
    playerStart: { r: 5, c: 0 },
    emitter: { r: 1, c: 0, dir: "R" },
    alarm: { r: 4, c: 6 },
    walls: [
      { r: 0, c: 4 },
      { r: 1, c: 5 },
      { r: 2, c: 2 },
      { r: 3, c: 4 },
      { r: 4, c: 1 }
    ],
    sensors: [
      { r: 5, c: 3 }
    ],
    movingBlockers: [
      // Moves vertically between row 1 and row 4 in col 2 (wait—col 2 has wall at r=2, so use col 5 or col 1)
      { axis: "v", col: 5, minRow: 2, maxRow: 4, speed: 0.0018, phase: 0 }
    ],
    securityLasers: [
      { start: { r: 2, c: 0 }, end: { r: 2, c: 1 }, interval: 2200, offset: 0 },
      { start: { r: 0, c: 3 }, end: { r: 0, c: 3 }, interval: 2400, offset: 900 }
    ],
    mirrors: [
      { r: 1, c: 3, type: "/" },  // needs "\" -> down
      { r: 4, c: 3, type: "/" }   // needs "\" -> right to alarm (timed past blocker at col 5!)
    ]
  },
  {
    name: "Level 3: Vault Firewall",
    desc: "Tight time limit! Navigate dual moving blockers, tripwire sensors, and a multi-bounce laser maze.",
    theme: "vault",
    timeLimit: 60, // seconds
    rows: 6,
    cols: 7,
    playerStart: { r: 5, c: 0 },
    emitter: { r: 0, c: 0, dir: "R" },
    alarm: { r: 5, c: 6 },
    walls: [
      { r: 0, c: 5 },
      { r: 2, c: 2 },
      { r: 2, c: 3 },
      { r: 3, c: 4 },
      { r: 4, c: 1 }
    ],
    sensors: [{ r: 4, c: 3 }],
    movingBlockers: [
      { axis: "h", row: 3, minCol: 0, maxCol: 3, speed: 0.0022, phase: 0 },
      { axis: "v", col: 5, minRow: 2, maxRow: 4, speed: 0.0019, phase: 1.5 }
    ],
    securityLasers: [
      { start: { r: 3, c: 0 }, end: { r: 3, c: 3 }, interval: 2400, offset: 1200 },
      { start: { r: 2, c: 6 }, end: { r: 4, c: 6 }, interval: 2200, offset: 600 }
    ],
    mirrors: [
      { r: 0, c: 3, type: "/" },
      { r: 1, c: 3, type: "/" },
      { r: 1, c: 5, type: "/" },
      { r: 5, c: 5, type: "/" }
    ]
  }
];

const DIRS = {
  R: { dr: 0, dc: 1, arrow: "→" },
  L: { dr: 0, dc: -1, arrow: "←" },
  U: { dr: -1, dc: 0, arrow: "↑" },
  D: { dr: 1, dc: 0, arrow: "↓" }
};

const REFLECT = {
  "/": { R: "U", U: "R", L: "D", D: "L" },
  "\\": { R: "D", D: "R", L: "U", U: "L" }
};

// Main Game States System
const GAME_STATES = {
  PLAYING: "PLAYING",
  WIN: "WIN",
  LOSE: "LOSE",
  COMPLETE: "COMPLETE"
};

let gameState = GAME_STATES.PLAYING;
let currentLevelIndex = 0;
let moves = 0;
let score = 0;
let levelScores = [];
let mirrors = [];
let levelWon = false;
let levelFailed = false;
let timeRemaining = null;
let lastFrameTime = performance.now();
let laserAlertMsg = "";
let laserAlertUntil = 0;

function addScore(points) {
  score += points;
  if (scoreDisplay) {
    scoreDisplay.textContent = String(score);
  }
}

// Dedicated Security Alarm object
const securityAlarm = {
  active: true,
  status: "ARMED", // "ARMED" | "ALERT" | "DISABLED"
  pulse: 0
};

function resetSecurityAlarm() {
  securityAlarm.active = true;
  securityAlarm.status = "ARMED";
  securityAlarm.pulse = 0;
}

// Live collision state updated every frame and on movement
const collisionState = {
  playerBlocked: false,
  blockedBy: null, // "wall" | "firewall" | "emitter" | "alarm" | "mirror" | "blocker" | null
  sensorHit: false,
  laserMirrorHits: 0,
  laserReachedAlarm: false,
  laserBlockedByBlocker: false,
  playerHitSecurityLaser: false
};

// Drag-and-drop & hover state for interactive mirrors
let draggedMirror = null;
let hoveredMirror = null;
let dragMoved = false;
let pointerDownPos = { x: 0, y: 0 };
let dragPos = { x: 0, y: 0 };

// Lightweight visual feedback sparks
const sparks = [];
function spawnSparks(x, y, color = "#00f0ff", count = 8) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const speed = 1.4 + Math.random() * 2.2;
    sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color });
  }
}

function updateAndDrawSparks() {
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.x += s.vx;
    s.y += s.vy;
    s.life -= 0.045;
    if (s.life <= 0) {
      sparks.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = s.life;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function getMovingBlockerPositions(level, now) {
  return (level.movingBlockers || []).map((b) => {
    const t = (Math.sin(now * b.speed + (b.phase || 0)) + 1) / 2;
    if (b.axis === "v") {
      const rFloat = b.minRow + t * (b.maxRow - b.minRow);
      return {
        x: WALL_PAD + b.col * CELL_SIZE + CELL_SIZE / 2,
        y: WALL_PAD + rFloat * CELL_SIZE + CELL_SIZE / 2,
        r: Math.round(rFloat),
        c: b.col
      };
    } else {
      const cFloat = b.minCol + t * (b.maxCol - b.minCol);
      return {
        x: WALL_PAD + cFloat * CELL_SIZE + CELL_SIZE / 2,
        y: WALL_PAD + b.row * CELL_SIZE + CELL_SIZE / 2,
        r: b.row,
        c: Math.round(cFloat)
      };
    }
  });
}

function drawMovingBlockers(blockers) {
  blockers.forEach((b) => {
    const size = CELL_SIZE - 20;
    const x = b.x - size / 2;
    const y = b.y - size / 2;
    ctx.save();
    ctx.fillStyle = "#3a1624";
    ctx.strokeStyle = "#ff5c7c";
    ctx.lineWidth = 2;
    ctx.shadowColor = "rgba(255, 59, 92, 0.45)";
    ctx.shadowBlur = 10;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);

    // Hazard stripe inside moving blocker
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255, 184, 0, 0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + size - 8);
    ctx.lineTo(x + size - 8, y + 8);
    ctx.stroke();
    ctx.restore();
  });
}

function isSecurityLaserActive(beam, now) {
  const cycle = Math.floor((now + (beam.offset || 0)) / beam.interval);
  return cycle % 2 === 0;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  }
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function drawSecurityLasers(level, now) {
  let detected = false;

  (level.securityLasers || []).forEach((beam) => {
    const s = centerOf(beam.start.r, beam.start.c);
    const e = centerOf(beam.end.r, beam.end.c);
    const active = isSecurityLaserActive(beam, now);

    // Draw emitter/receiver anchor nodes at start and end points
    [s, e].forEach((pt) => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = active ? "#3d0b17" : "#182236";
      ctx.fill();
      ctx.strokeStyle = active ? "#ff3b5c" : "#4b628a";
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    if (active) {
      // Glowing red security laser beam
      ctx.save();
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(e.x, e.y);
      ctx.strokeStyle = "rgba(255, 59, 92, 0.3)";
      ctx.lineWidth = 10;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(e.x, e.y);
      ctx.strokeStyle = "#ff3b5c";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // Basic laser detection against player position
      const dist = pointToSegmentDist(player.x, player.y, s.x, s.y, e.x, e.y);
      if (dist < player.radius) {
        detected = true;
      }
    } else {
      // Faint dashed line showing beam path while deactivated
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(e.x, e.y);
      ctx.strokeStyle = "rgba(255, 59, 92, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  });

  collisionState.playerHitSecurityLaser = detected;
  if (detected && !levelWon) {
    // Reset player to starting position on detection
    const start = centerOf(level.playerStart.r, level.playerStart.c);
    player.x = start.x;
    player.y = start.y;
    laserAlertMsg = "DETECTED! Security laser triggered — returning to start.";
    laserAlertUntil = now + 2200;
    SoundManager.playAlarm();
  }
}

// Player character state (position in pixels inside the room, facing direction)
const player = {
  x: 0,
  y: 0,
  radius: 15,
  speed: 22,
  facing: "R"
};

function getLevel() {
  return LEVELS[currentLevelIndex];
}

function loadLevel(index) {
  currentLevelIndex = index;
  const level = getLevel();
  moves = 0;
  levelWon = false;
  levelFailed = false;
  gameState = GAME_STATES.PLAYING;
  timeRemaining = level.timeLimit ? level.timeLimit : null;
  lastFrameTime = performance.now();
  resetSecurityAlarm();
  mirrors = level.mirrors.map((m) => ({ ...m }));

  canvas.width = level.cols * CELL_SIZE + WALL_PAD * 2;
  canvas.height = level.rows * CELL_SIZE + WALL_PAD * 2;

  // Set player's starting position for this level
  const start = centerOf(level.playerStart.r, level.playerStart.c);
  player.x = start.x;
  player.y = start.y;
  player.facing = "R";

  levelDisplay.textContent = `${index + 1} / ${LEVELS.length}`;
  levelTitle.textContent = level.name;
  levelDesc.textContent = level.desc;
  movesDisplay.textContent = "0";
  btnNext.hidden = true;
  messageEl.textContent = "";

  drawGame();
}

function centerOf(r, c) {
  return {
    x: WALL_PAD + c * CELL_SIZE + CELL_SIZE / 2,
    y: WALL_PAD + r * CELL_SIZE + CELL_SIZE / 2
  };
}

function traceLaser(blockers = []) {
  const level = getLevel();
  let r = level.emitter.r;
  let c = level.emitter.c;
  let dir = level.emitter.dir;
  const points = [centerOf(r, c)];
  const visited = new Set();
  let outcome = "armed";
  let triggeredSensor = null;
  let mirrorHits = 0;
  let blockedByBlocker = false;

  for (let step = 0; step < 64; step++) {
    const key = `${r},${c},${dir}`;
    if (visited.has(key)) break;
    visited.add(key);

    const nr = r + DIRS[dir].dr;
    const nc = c + DIRS[dir].dc;

    if (nr < 0 || nr >= level.rows || nc < 0 || nc >= level.cols) {
      const cur = centerOf(r, c);
      points.push({
        x: cur.x + DIRS[dir].dc * (CELL_SIZE / 2),
        y: cur.y + DIRS[dir].dr * (CELL_SIZE / 2)
      });
      break;
    }

    r = nr;
    c = nc;
    points.push(centerOf(r, c));

    if (level.walls.some((w) => w.r === r && w.c === c)) break;
    if (blockers.some((b) => b.r === r && b.c === c)) {
      blockedByBlocker = true;
      break;
    }

    if (level.sensors.some((s) => s.r === r && s.c === c)) {
      outcome = "alert";
      triggeredSensor = { r, c };
      break;
    }

    if (level.alarm.r === r && level.alarm.c === c) {
      outcome = "disabled";
      break;
    }

    const mirror = mirrors.find((m) => m.r === r && m.c === c);
    if (mirror) {
      mirrorHits += 1;
      dir = REFLECT[mirror.type][dir];
    }
  }

  collisionState.laserMirrorHits = mirrorHits;
  collisionState.sensorHit = outcome === "alert";
  collisionState.laserReachedAlarm = outcome === "disabled";
  collisionState.laserBlockedByBlocker = blockedByBlocker;

  return { points, outcome, triggeredSensor };
}

function drawSecurityRoom(level) {
  const roomW = level.cols * CELL_SIZE;
  const roomH = level.rows * CELL_SIZE;

  // Outer reinforced concrete / steel perimeter wall (distinct Vault theme for levels 2 & 3)
  const isVault = level.theme === "vault";
  ctx.fillStyle = isVault ? "#1d1421" : "#162033";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = isVault ? "#522536" : "#2b3e5e";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  // Subtle corner bolts on outer wall
  ctx.fillStyle = "#3f5880";
  const bolts = [
    [9, 9],
    [canvas.width - 9, 9],
    [9, canvas.height - 9],
    [canvas.width - 9, canvas.height - 9]
  ];
  bolts.forEach(([bx, by]) => {
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // Main security room floor base
  ctx.fillStyle = "#080e1a";
  ctx.fillRect(WALL_PAD, WALL_PAD, roomW, roomH);

  // Checkerboard metallic floor tiles
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const tx = WALL_PAD + c * CELL_SIZE;
      const ty = WALL_PAD + r * CELL_SIZE;
      ctx.fillStyle = (r + c) % 2 === 0 ? "#0a1222" : "#0d1629";
      ctx.fillRect(tx, ty, CELL_SIZE, CELL_SIZE);

      // Subtle tile inner seam
      ctx.strokeStyle = "rgba(42, 66, 105, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(tx, ty, CELL_SIZE, CELL_SIZE);
    }
  }

  // Highlighted Laser Security Area border (hazard amber dashed frame)
  ctx.save();
  ctx.strokeStyle = "rgba(255, 184, 0, 0.45)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(WALL_PAD + 3, WALL_PAD + 3, roomW - 6, roomH - 6);
  ctx.restore();

  // Floor vent detail in top-left corner area of the security zone
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.fillRect(WALL_PAD + 8, WALL_PAD + roomH - 22, 26, 14);
  ctx.strokeStyle = "rgba(84, 118, 168, 0.4)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(WALL_PAD + 11, WALL_PAD + roomH - 19 + i * 3);
    ctx.lineTo(WALL_PAD + 31, WALL_PAD + roomH - 19 + i * 3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGame() {
  const level = getLevel();
  const now = performance.now();
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  // Update countdown timer for timed levels
  if (gameState === GAME_STATES.PLAYING && timeRemaining !== null) {
    timeRemaining = Math.max(0, timeRemaining - dt);
    if (timeRemaining <= 0) {
      levelFailed = true;
      gameState = GAME_STATES.LOSE;
      SoundManager.playLose();
    }
  }

  // Update HUD timer display
  if (timerDisplay) {
    if (timeRemaining === null) {
      timerDisplay.textContent = "∞";
      timerDisplay.style.color = "#84a0c4";
    } else {
      timerDisplay.textContent = `${Math.ceil(timeRemaining)}s`;
      timerDisplay.style.color = timeRemaining <= 10 ? "#ff3b5c" : "#ffb800";
    }
  }

  const blockers = getMovingBlockerPositions(level, now);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw 2D security room background, walls, floor tiles, and laser security zone
  drawSecurityRoom(level);

  // Internal Walls (Firewalls)
  level.walls.forEach(({ r, c }) => {
    const x = WALL_PAD + c * CELL_SIZE + 4;
    const y = WALL_PAD + r * CELL_SIZE + 4;
    const size = CELL_SIZE - 8;
    ctx.fillStyle = "#16233b";
    ctx.strokeStyle = "#314c78";
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, size, size);
    ctx.strokeRect(x, y, size, size);

    // Diagonal structural brace
    ctx.strokeStyle = "rgba(72, 108, 160, 0.25)";
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 6);
    ctx.lineTo(x + size - 6, y + size - 6);
    ctx.moveTo(x + size - 6, y + 6);
    ctx.lineTo(x + 6, y + size - 6);
    ctx.stroke();
  });

  // Trace laser first (including moving blockers!) so we know outcome
  const { points, outcome, triggeredSensor } = traceLaser(blockers);
  const beamColor =
    outcome === "disabled" ? "#2cff8c" : outcome === "alert" ? "#ff3b5c" : "#00f0ff";

  // Draw laser beam glow + core
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = beamColor;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 12;
  ctx.stroke();

  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.globalAlpha = 1;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();

  // Tripwire Sensors
  level.sensors.forEach(({ r, c }) => {
    const { x, y } = centerOf(r, c);
    const hit = triggeredSensor && triggeredSensor.r === r && triggeredSensor.c === c;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = hit ? "#ff3b5c" : "#2b0a14";
    ctx.strokeStyle = "#ff3b5c";
    ctx.lineWidth = 2;
    ctx.fillRect(-16, -16, 32, 32);
    ctx.strokeRect(-16, -16, 32, 32);
    ctx.restore();

    ctx.fillStyle = hit ? "#fff" : "#ff3b5c";
    ctx.font = "bold 16px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", x, y + 1);
  });

  // Mirrors (movable, rotatable & hover-highlighted)
  mirrors.forEach((m) => {
    const isDragged = draggedMirror === m;
    const isHovered = hoveredMirror === m && !draggedMirror;
    const pos = isDragged ? dragPos : centerOf(m.r, m.c);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    if (isHovered) {
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(0, 240, 255, 0.5)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (isDragged) {
      ctx.globalAlpha = 0.85;
      ctx.scale(1.12, 1.12);
    }
    ctx.rotate(m.type === "/" ? -Math.PI / 4 : Math.PI / 4);
    ctx.fillStyle = "#9ef7ff";
    ctx.shadowColor = "#00f0ff";
    ctx.shadowBlur = isDragged || isHovered ? 16 : 10;
    ctx.fillRect(-26, -4, 52, 8);
    ctx.restore();
  });

  // Emitter
  const em = centerOf(level.emitter.r, level.emitter.c);
  ctx.fillStyle = "#102a3d";
  ctx.strokeStyle = "#00f0ff";
  ctx.lineWidth = 2;
  ctx.fillRect(em.x - 18, em.y - 18, 36, 36);
  ctx.strokeRect(em.x - 18, em.y - 18, 36, 36);
  ctx.fillStyle = "#00f0ff";
  ctx.font = "bold 18px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(DIRS[level.emitter.dir].arrow, em.x, em.y + 1);

  // Draw security laser beams (horizontal/vertical with activation cycle)
  drawSecurityLasers(level, now);

  // Draw moving security blockers
  drawMovingBlockers(blockers);

  // Update security alarm activation / disabling state
  if (outcome === "disabled") {
    securityAlarm.active = false;
    securityAlarm.status = "DISABLED";
  } else if (now < laserAlertUntil || outcome === "alert") {
    securityAlarm.active = true;
    securityAlarm.status = "ALERT";
  } else {
    securityAlarm.active = true;
    securityAlarm.status = "ARMED";
  }

  // Draw Security Alarm object with pulsing state ring & label
  const al = centerOf(level.alarm.r, level.alarm.c);
  securityAlarm.pulse = (Math.sin(now / 260) + 1) / 2;
  const alColor =
    securityAlarm.status === "DISABLED"
      ? "#2cff8c"
      : securityAlarm.status === "ALERT"
      ? "#ff3b5c"
      : "#ffb800";
  const alBg =
    securityAlarm.status === "DISABLED"
      ? "#062b18"
      : securityAlarm.status === "ALERT"
      ? "#3d0b17"
      : "#2b1a00";

  if (securityAlarm.active) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(al.x, al.y, 24 + securityAlarm.pulse * 6, 0, Math.PI * 2);
    ctx.strokeStyle = alColor;
    ctx.globalAlpha = 0.25 + securityAlarm.pulse * 0.35;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(al.x, al.y, 20, 0, Math.PI * 2);
  ctx.fillStyle = alBg;
  ctx.fill();
  ctx.strokeStyle = alColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = alColor;
  ctx.font = "bold 9px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(securityAlarm.status, al.x, al.y + 1);

  // Training level guidance hint (only shown before completion)
  if (level.isTraining && securityAlarm.active) {
    const m = mirrors[0];
    const mp = centerOf(m.r, m.c);
    ctx.save();
    ctx.fillStyle = "rgba(0, 240, 255, 0.9)";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CLICK TO ROTATE", mp.x, mp.y - 32);
    ctx.restore();
  }

  // Player character sprite
  drawPlayer();

  // Visual feedback sparks
  updateAndDrawSparks();

  // Update HUD
  if (gameState === GAME_STATES.LOSE) {
    securityAlarm.active = true;
    securityAlarm.status = "ALERT";
    statusDisplay.textContent = "TIME OUT";
    statusDisplay.className = "value status-alert";
    messageEl.style.color = "#ff3b5c";
    messageEl.textContent = "Time's up! Security locked down. Click Reset Level to try again.";
  } else if (!securityAlarm.active) {
    if (!levelWon) {
      levelWon = true;
      gameState =
        currentLevelIndex < LEVELS.length - 1 ? GAME_STATES.WIN : GAME_STATES.COMPLETE;
      const timeBonus = timeRemaining !== null ? Math.ceil(timeRemaining) * 5 : 0;
      const levelPoints = 100 + timeBonus;
      levelScores[currentLevelIndex] = levelPoints;
      addScore(levelPoints);
      SoundManager.playWin();
      const winPos = centerOf(level.alarm.r, level.alarm.c);
      spawnSparks(winPos.x, winPos.y, "#2cff8c", 16);
    }
    statusDisplay.textContent = "ALARM DISABLED";
    statusDisplay.className = "value status-disabled";
    messageEl.style.color = "#2cff8c";
    const earned = levelScores[currentLevelIndex] || 0;
    if (level.isTraining) {
      messageEl.textContent = `Training Complete! +${earned} pts. Alarm disabled.`;
      btnNext.hidden = false;
    } else if (currentLevelIndex < LEVELS.length - 1) {
      messageEl.textContent = `Access granted! +${earned} pts. Proceed to the next level.`;
      btnNext.hidden = false;
    } else {
      messageEl.textContent = `All alarms disabled! Final Score: ${score} pts.`;
    }
  } else if (now < laserAlertUntil) {
    statusDisplay.textContent = "ALARM ALERT";
    statusDisplay.className = "value status-alert";
    messageEl.style.color = "#ff3b5c";
    messageEl.textContent = laserAlertMsg;
  } else if (outcome === "alert") {
    statusDisplay.textContent = "TRIPWIRE HIT";
    statusDisplay.className = "value status-alert";
    messageEl.style.color = "#ff3b5c";
    messageEl.textContent = "Warning: Laser hit a tripwire sensor! Redirect the beam.";
  } else {
    statusDisplay.textContent = "ALARM ARMED";
    statusDisplay.className = "value status-armed";
    messageEl.textContent = "";
  }

  // Draw state overlay banner on canvas for WIN / LOSE / COMPLETE
  if (gameState !== GAME_STATES.PLAYING) {
    ctx.save();
    ctx.fillStyle = "rgba(7, 11, 20, 0.72)";
    ctx.fillRect(WALL_PAD, canvas.height / 2 - 34, canvas.width - WALL_PAD * 2, 68);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    if (gameState === GAME_STATES.LOSE) {
      ctx.fillStyle = "#ff3b5c";
      ctx.fillText("SYSTEM LOCKOUT — TIME OUT", canvas.width / 2, canvas.height / 2 - 8);
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillStyle = "#e2f1ff";
      ctx.fillText("Click Reset Level to try again", canvas.width / 2, canvas.height / 2 + 16);
    } else if (gameState === GAME_STATES.COMPLETE) {
      ctx.fillStyle = "#2cff8c";
      ctx.fillText("MISSION COMPLETE — ALL ALARMS DISABLED", canvas.width / 2, canvas.height / 2 - 8);
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillStyle = "#e2f1ff";
      ctx.fillText(`Final Score: ${score} pts`, canvas.width / 2, canvas.height / 2 + 16);
    } else {
      ctx.fillStyle = "#2cff8c";
      ctx.fillText("ALARM DISABLED — LEVEL CLEARED", canvas.width / 2, canvas.height / 2 - 8);
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillStyle = "#e2f1ff";
      ctx.fillText("Click Next Level to continue", canvas.width / 2, canvas.height / 2 + 16);
    }
    ctx.restore();
  }
}

function drawPlayer() {
  const { x, y, radius, facing } = player;
  const angle =
    facing === "R" ? 0 : facing === "D" ? Math.PI / 2 : facing === "L" ? Math.PI : -Math.PI / 2;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Subtle ground shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.arc(-1, 2, radius + 1, 0, Math.PI * 2);
  ctx.fill();

  // Hacking pack (back)
  ctx.fillStyle = "#1b2c47";
  ctx.strokeStyle = "#486b9e";
  ctx.lineWidth = 1.5;
  ctx.fillRect(-radius - 2, -9, 8, 18);
  ctx.strokeRect(-radius - 2, -9, 8, 18);

  // Body / stealth suit
  ctx.fillStyle = "#1d3557";
  ctx.strokeStyle = "#00f0ff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing cyan visor facing forward
  ctx.fillStyle = "#00f0ff";
  ctx.shadowColor = "#00f0ff";
  ctx.shadowBlur = 8;
  ctx.fillRect(4, -7, 7, 14);
  ctx.restore();
}

function circleHitsRect(cx, cy, radius, rx, ry, rw, rh) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

function getPlayerCollision(nx, ny) {
  const level = getLevel();
  const minX = WALL_PAD + player.radius;
  const maxX = WALL_PAD + level.cols * CELL_SIZE - player.radius;
  const minY = WALL_PAD + player.radius;
  const maxY = WALL_PAD + level.rows * CELL_SIZE - player.radius;

  // Outer perimeter room walls
  if (nx < minX || nx > maxX || ny < minY || ny > maxY) {
    return "wall";
  }

  // Internal firewall blocks
  for (const w of level.walls) {
    const wx = WALL_PAD + w.c * CELL_SIZE + 4;
    const wy = WALL_PAD + w.r * CELL_SIZE + 4;
    if (circleHitsRect(nx, ny, player.radius, wx, wy, CELL_SIZE - 8, CELL_SIZE - 8)) {
      return "firewall";
    }
  }

  // Emitter console
  const em = centerOf(level.emitter.r, level.emitter.c);
  if (circleHitsRect(nx, ny, player.radius, em.x - 18, em.y - 18, 36, 36)) {
    return "emitter";
  }

  // Alarm core
  const al = centerOf(level.alarm.r, level.alarm.c);
  if (Math.hypot(nx - al.x, ny - al.y) < player.radius + 18) {
    return "alarm";
  }

  // Mirrors
  for (const m of mirrors) {
    const mp = centerOf(m.r, m.c);
    if (Math.hypot(nx - mp.x, ny - mp.y) < player.radius + 14) {
      return "mirror";
    }
  }

  return null;
}

function canMoveTo(nx, ny) {
  const hit = getPlayerCollision(nx, ny);
  collisionState.playerBlocked = hit !== null;
  collisionState.blockedBy = hit;
  return hit === null;
}

// Keyboard movement (Arrow keys & WASD)
window.addEventListener("keydown", (e) => {
  if (levelFailed) return;
  const key = e.key.toLowerCase();
  let dx = 0;
  let dy = 0;

  if (key === "arrowup" || key === "w") {
    dy = -player.speed;
    player.facing = "U";
  } else if (key === "arrowdown" || key === "s") {
    dy = player.speed;
    player.facing = "D";
  } else if (key === "arrowleft" || key === "a") {
    dx = -player.speed;
    player.facing = "L";
  } else if (key === "arrowright" || key === "d") {
    dx = player.speed;
    player.facing = "R";
  } else {
    return;
  }

  e.preventDefault();
  const nx = player.x + dx;
  const ny = player.y + dy;
  if (canMoveTo(nx, ny)) {
    player.x = nx;
    player.y = ny;
    drawGame();
  }
});

function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY
  };
}

function coordsToCell(x, y) {
  const lx = x - WALL_PAD;
  const ly = y - WALL_PAD;
  if (lx < 0 || ly < 0) return null;
  const level = getLevel();
  const c = Math.floor(lx / CELL_SIZE);
  const r = Math.floor(ly / CELL_SIZE);
  if (r < 0 || r >= level.rows || c < 0 || c >= level.cols) return null;
  return { r, c };
}

function isTileFreeForMirror(r, c, ignoreMirror) {
  const level = getLevel();
  if (level.emitter.r === r && level.emitter.c === c) return false;
  if (level.alarm.r === r && level.alarm.c === c) return false;
  if (level.walls.some((w) => w.r === r && w.c === c)) return false;
  if (level.sensors.some((s) => s.r === r && s.c === c)) return false;
  if (mirrors.some((m) => m !== ignoreMirror && m.r === r && m.c === c)) return false;
  return true;
}

// Pointer events: click a mirror to rotate, or drag it to a new open tile
canvas.addEventListener("pointerdown", (e) => {
  if (levelWon || levelFailed) return;
  const pos = getCanvasCoords(e);
  const cell = coordsToCell(pos.x, pos.y);
  if (!cell) return;

  const mirror = mirrors.find((m) => m.r === cell.r && m.c === cell.c);
  if (mirror) {
    draggedMirror = mirror;
    dragMoved = false;
    pointerDownPos = pos;
    dragPos = pos;
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener("pointermove", (e) => {
  const pos = getCanvasCoords(e);
  if (!draggedMirror) {
    const cell = coordsToCell(pos.x, pos.y);
    hoveredMirror = cell ? mirrors.find((m) => m.r === cell.r && m.c === cell.c) || null : null;
    return;
  }
  dragPos = pos;
  if (Math.hypot(pos.x - pointerDownPos.x, pos.y - pointerDownPos.y) > 8) {
    dragMoved = true;
  }
});

canvas.addEventListener("pointerup", (e) => {
  if (!draggedMirror) return;
  const pos = getCanvasCoords(e);
  const target = coordsToCell(pos.x, pos.y);

  if (dragMoved && target && isTileFreeForMirror(target.r, target.c, draggedMirror)) {
    // Move mirror to the new open tile
    if (draggedMirror.r !== target.r || draggedMirror.c !== target.c) {
      draggedMirror.r = target.r;
      draggedMirror.c = target.c;
      moves += 1;
      movesDisplay.textContent = String(moves);
      addScore(10);
      SoundManager.playLaser();
      const mp = centerOf(draggedMirror.r, draggedMirror.c);
      spawnSparks(mp.x, mp.y, "#00f0ff", 8);
    }
  } else if (!dragMoved) {
    // Click rotates mirror 90 degrees between "/" and "\"
    draggedMirror.type = draggedMirror.type === "/" ? "\\" : "/";
    moves += 1;
    movesDisplay.textContent = String(moves);
    addScore(10);
    SoundManager.playLaser();
    const mp = centerOf(draggedMirror.r, draggedMirror.c);
    spawnSparks(mp.x, mp.y, "#00f0ff", 8);
  }

  draggedMirror = null;
  dragMoved = false;
  drawGame();
});

btnReset.addEventListener("click", () => loadLevel(currentLevelIndex));
btnRestart.addEventListener("click", () => {
  score = 0;
  levelScores = [];
  if (scoreDisplay) scoreDisplay.textContent = "0";
  laserAlertMsg = "";
  laserAlertUntil = 0;
  loadLevel(0);
});
btnNext.addEventListener("click", () => {
  if (currentLevelIndex < LEVELS.length - 1) {
    loadLevel(currentLevelIndex + 1);
  }
});

// Start Level 1 and continuous animation loop for laser activation/deactivation
loadLevel(0);
function gameLoop() {
  drawGame();
  requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);
