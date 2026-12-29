// Laser Hacker - HTML5 Canvas Engine
// Objective: Route the laser beam into the Alarm Core to disable the alarm.

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const levelDisplay = document.getElementById("level-display");
const statusDisplay = document.getElementById("status-display");
const movesDisplay = document.getElementById("moves-display");
const levelTitle = document.getElementById("level-title");
const levelDesc = document.getElementById("level-desc");
const messageEl = document.getElementById("message");
const btnReset = document.getElementById("btn-reset");
const btnNext = document.getElementById("btn-next");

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
    desc: "Use WASD / Arrow Keys to move your hacker. Click mirrors to rotate them and disable the Alarm Core.",
    rows: 5,
    cols: 6,
    playerStart: { r: 4, c: 0 },
    emitter: { r: 1, c: 0, dir: "R" },
    alarm: { r: 3, c: 5 },
    walls: [
      { r: 1, c: 5 },
      { r: 2, c: 2 }
    ],
    sensors: [],
    securityLasers: [
      // Horizontal laser beam (left to right)
      { start: { r: 2, c: 0 }, end: { r: 2, c: 1 }, interval: 2200, offset: 0 },
      // Vertical laser beam (top to bottom)
      { start: { r: 0, c: 4 }, end: { r: 2, c: 4 }, interval: 2600, offset: 1100 }
    ],
    mirrors: [
      { r: 1, c: 3, type: "/" },
      { r: 3, c: 3, type: "/" }
    ]
  },
  {
    name: "Level 3: Vault Firewall",
    desc: "Use WASD / Arrow Keys to move around firewalls. Route the laser past the Tripwire Sensor to the Alarm Core.",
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
    securityLasers: [
      // Vertical beam
      { start: { r: 1, c: 2 }, end: { r: 1, c: 2 }, interval: 2000, offset: 0 },
      // Horizontal beam
      { start: { r: 3, c: 0 }, end: { r: 3, c: 3 }, interval: 2400, offset: 1200 },
      // Vertical beam near exit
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

let currentLevelIndex = 0;
let moves = 0;
let mirrors = [];
let levelWon = false;
let laserAlertMsg = "";
let laserAlertUntil = 0;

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
  blockedBy: null, // "wall" | "firewall" | "emitter" | "alarm" | "mirror" | null
  sensorHit: false,
  laserMirrorHits: 0,
  laserReachedAlarm: false,
  playerHitSecurityLaser: false
};

// Drag-and-drop state for movable mirrors
let draggedMirror = null;
let dragMoved = false;
let pointerDownPos = { x: 0, y: 0 };
let dragPos = { x: 0, y: 0 };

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

function traceLaser() {
  const level = getLevel();
  let r = level.emitter.r;
  let c = level.emitter.c;
  let dir = level.emitter.dir;
  const points = [centerOf(r, c)];
  const visited = new Set();
  let outcome = "armed";
  let triggeredSensor = null;
  let mirrorHits = 0;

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

  return { points, outcome, triggeredSensor };
}

function drawSecurityRoom(level) {
  const roomW = level.cols * CELL_SIZE;
  const roomH = level.rows * CELL_SIZE;

  // Outer reinforced concrete / steel perimeter wall
  ctx.fillStyle = "#162033";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#2b3e5e";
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

  // Trace laser first so we know outcome
  const { points, outcome, triggeredSensor } = traceLaser();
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

  // Mirrors (movable & rotatable)
  mirrors.forEach((m) => {
    const isDragged = draggedMirror === m;
    const pos = isDragged ? dragPos : centerOf(m.r, m.c);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    if (isDragged) {
      ctx.globalAlpha = 0.85;
      ctx.scale(1.12, 1.12);
    }
    ctx.rotate(m.type === "/" ? -Math.PI / 4 : Math.PI / 4);
    ctx.fillStyle = "#9ef7ff";
    ctx.shadowColor = "#00f0ff";
    ctx.shadowBlur = isDragged ? 16 : 10;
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
  const now = performance.now();
  drawSecurityLasers(level, now);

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

  // Update HUD
  if (!securityAlarm.active) {
    levelWon = true;
    statusDisplay.textContent = "ALARM DISABLED";
    statusDisplay.className = "value status-disabled";
    messageEl.style.color = "#2cff8c";
    if (level.isTraining) {
      messageEl.textContent = "Training Complete! You redirected the laser and disabled the alarm.";
      btnNext.hidden = false;
    } else if (currentLevelIndex < LEVELS.length - 1) {
      messageEl.textContent = "Access granted! Alarm disabled. Proceed to the next level.";
      btnNext.hidden = false;
    } else {
      messageEl.textContent = "All alarms disabled! You hacked the entire system.";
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
  if (levelWon) return;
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
  if (!draggedMirror) return;
  const pos = getCanvasCoords(e);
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
    }
  } else if (!dragMoved) {
    // Click rotates mirror 90 degrees between "/" and "\"
    draggedMirror.type = draggedMirror.type === "/" ? "\\" : "/";
    moves += 1;
    movesDisplay.textContent = String(moves);
  }

  draggedMirror = null;
  dragMoved = false;
  drawGame();
});

btnReset.addEventListener("click", () => loadLevel(currentLevelIndex));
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
