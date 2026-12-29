// Laser Hacker - Core Game Logic
// Objective: Route the laser beam into the Alarm Core to disable the alarm.

const LEVELS = [
  {
    name: "Level 1: Perimeter Breach",
    desc: "Click the mirrors to rotate them and bounce the laser beam into the Alarm Core.",
    rows: 5,
    cols: 6,
    emitter: { r: 1, c: 0, dir: "R" },
    alarm: { r: 3, c: 5 },
    walls: [
      { r: 1, c: 5 },
      { r: 2, c: 2 }
    ],
    sensors: [],
    mirrors: [
      // Start misoriented so the player solves it
      { r: 1, c: 3, type: "/" },  // needs to be "\" to send down
      { r: 3, c: 3, type: "/" }   // needs to be "\" to send right
    ]
  },
  {
    name: "Level 2: Vault Firewall",
    desc: "Avoid the red Tripwire Sensor! Route the laser cleanly around the firewalls to disable the vault alarm.",
    rows: 6,
    cols: 7,
    emitter: { r: 0, c: 0, dir: "R" },
    alarm: { r: 5, c: 6 },
    walls: [
      { r: 0, c: 5 },
      { r: 2, c: 2 },
      { r: 2, c: 3 },
      { r: 3, c: 4 },
      { r: 4, c: 1 }
    ],
    sensors: [
      { r: 4, c: 3 }
    ],
    mirrors: [
      { r: 0, c: 3, type: "/" },  // needs "\" -> down
      { r: 1, c: 3, type: "/" },  // needs "\" -> right
      { r: 1, c: 5, type: "/" },  // needs "\" -> down
      { r: 5, c: 5, type: "/" }   // needs "\" -> right
    ]
  }
];

const DIRS = {
  R: { dr: 0, dc: 1, arrow: "→" },
  L: { dr: 0, dc: -1, arrow: "←" },
  U: { dr: -1, dc: 0, arrow: "↑" },
  D: { dr: 1, dc: 0, arrow: "↓" }
};

// Mirror reflection map
const REFLECT = {
  "/": { R: "U", U: "R", L: "D", D: "L" },
  "\\": { R: "D", D: "R", L: "U", U: "L" }
};

let currentLevelIndex = 0;
let moves = 0;
let mirrors = [];
let levelWon = false;

const gridEl = document.getElementById("grid");
const laserLayer = document.getElementById("laser-layer");
const levelDisplay = document.getElementById("level-display");
const statusDisplay = document.getElementById("status-display");
const movesDisplay = document.getElementById("moves-display");
const levelTitle = document.getElementById("level-title");
const levelDesc = document.getElementById("level-desc");
const messageEl = document.getElementById("message");
const btnReset = document.getElementById("btn-reset");
const btnNext = document.getElementById("btn-next");

function getLevel() {
  return LEVELS[currentLevelIndex];
}

function loadLevel(index) {
  currentLevelIndex = index;
  const level = getLevel();
  moves = 0;
  levelWon = false;
  mirrors = level.mirrors.map((m) => ({ ...m }));

  levelDisplay.textContent = `${index + 1} / ${LEVELS.length}`;
  levelTitle.textContent = level.name;
  levelDesc.textContent = level.desc;
  movesDisplay.textContent = "0";
  btnNext.hidden = true;
  messageEl.textContent = "";

  renderGrid();
  traceLaser();
}

function renderGrid() {
  const level = getLevel();
  gridEl.innerHTML = "";
  gridEl.style.gridTemplateColumns = `repeat(${level.cols}, 1fr)`;
  gridEl.style.gridTemplateRows = `repeat(${level.rows}, 1fr)`;

  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.r = r;
      cell.dataset.c = c;

      if (level.emitter.r === r && level.emitter.c === c) {
        const icon = document.createElement("div");
        icon.className = "emitter-icon";
        icon.textContent = DIRS[level.emitter.dir].arrow;
        cell.appendChild(icon);
      } else if (level.alarm.r === r && level.alarm.c === c) {
        const icon = document.createElement("div");
        icon.className = "alarm-icon";
        icon.id = "alarm-node";
        icon.textContent = "ALM";
        cell.appendChild(icon);
      } else if (level.walls.some((w) => w.r === r && w.c === c)) {
        cell.classList.add("cell-wall");
      } else if (level.sensors.some((s) => s.r === r && s.c === c)) {
        const icon = document.createElement("div");
        icon.className = "sensor-icon";
        icon.id = `sensor-${r}-${c}`;
        icon.innerHTML = "<span>!</span>";
        cell.appendChild(icon);
      } else {
        const mirror = mirrors.find((m) => m.r === r && m.c === c);
        if (mirror) {
          cell.classList.add("cell-mirror");
          const bar = document.createElement("div");
          bar.className = `mirror-bar ${mirror.type === "/" ? "mirror-slash" : "mirror-backslash"}`;
          cell.appendChild(bar);
          cell.addEventListener("click", () => rotateMirror(mirror, bar));
        }
      }

      gridEl.appendChild(cell);
    }
  }
}

function rotateMirror(mirror, barEl) {
  if (levelWon) return;
  mirror.type = mirror.type === "/" ? "\\" : "/";
  barEl.className = `mirror-bar ${mirror.type === "/" ? "mirror-slash" : "mirror-backslash"}`;
  moves += 1;
  movesDisplay.textContent = String(moves);
  traceLaser();
}

function cellCenter(r, c) {
  const cell = gridEl.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
  const boardRect = gridEl.getBoundingClientRect();
  const rect = cell.getBoundingClientRect();
  return {
    x: rect.left - boardRect.left + rect.width / 2,
    y: rect.top - boardRect.top + rect.height / 2
  };
}

function traceLaser() {
  const level = getLevel();
  const boardRect = gridEl.getBoundingClientRect();
  laserLayer.setAttribute("viewBox", `0 0 ${boardRect.width} ${boardRect.height}`);
  laserLayer.innerHTML = "";

  // Reset visual states
  const alarmEl = document.getElementById("alarm-node");
  if (alarmEl) alarmEl.classList.remove("disabled");
  level.sensors.forEach((s) => {
    const el = document.getElementById(`sensor-${s.r}-${s.c}`);
    if (el) el.classList.remove("triggered");
  });

  let r = level.emitter.r;
  let c = level.emitter.c;
  let dir = level.emitter.dir;
  const points = [cellCenter(r, c)];
  const visited = new Set();
  let outcome = "armed";

  for (let step = 0; step < 64; step++) {
    const key = `${r},${c},${dir}`;
    if (visited.has(key)) break;
    visited.add(key);

    const nr = r + DIRS[dir].dr;
    const nc = c + DIRS[dir].dc;

    // Exit grid
    if (nr < 0 || nr >= level.rows || nc < 0 || nc >= level.cols) {
      const cur = cellCenter(r, c);
      const cellSize = boardRect.width / level.cols;
      points.push({
        x: cur.x + DIRS[dir].dc * (cellSize * 0.5),
        y: cur.y + DIRS[dir].dr * (cellSize * 0.5)
      });
      break;
    }

    r = nr;
    c = nc;
    points.push(cellCenter(r, c));

    if (level.walls.some((w) => w.r === r && w.c === c)) {
      break;
    }

    if (level.sensors.some((s) => s.r === r && s.c === c)) {
      const sensorEl = document.getElementById(`sensor-${r}-${c}`);
      if (sensorEl) sensorEl.classList.add("triggered");
      outcome = "alert";
      break;
    }

    if (level.alarm.r === r && level.alarm.c === c) {
      if (alarmEl) alarmEl.classList.add("disabled");
      outcome = "disabled";
      break;
    }

    const mirror = mirrors.find((m) => m.r === r && m.c === c);
    if (mirror) {
      dir = REFLECT[mirror.type][dir];
    }
  }

  // Draw laser polyline
  const color = outcome === "disabled" ? "#2cff8c" : outcome === "alert" ? "#ff3b5c" : "#00f0ff";
  const d = points.map((p) => `${p.x},${p.y}`).join(" ");

  const glow = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  glow.setAttribute("points", d);
  glow.setAttribute("fill", "none");
  glow.setAttribute("stroke", color);
  glow.setAttribute("stroke-width", "10");
  glow.setAttribute("stroke-linecap", "round");
  glow.setAttribute("stroke-linejoin", "round");
  glow.setAttribute("opacity", "0.28");

  const beam = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  beam.setAttribute("points", d);
  beam.setAttribute("fill", "none");
  beam.setAttribute("stroke", color);
  beam.setAttribute("stroke-width", "3.5");
  beam.setAttribute("stroke-linecap", "round");
  beam.setAttribute("stroke-linejoin", "round");

  laserLayer.appendChild(glow);
  laserLayer.appendChild(beam);

  if (outcome === "disabled") {
    levelWon = true;
    statusDisplay.textContent = "ALARM DISABLED";
    statusDisplay.className = "value status-disabled";
    if (currentLevelIndex < LEVELS.length - 1) {
      messageEl.style.color = "#2cff8c";
      messageEl.textContent = "Access granted! Alarm disabled. Proceed to the next level.";
      btnNext.hidden = false;
    } else {
      messageEl.style.color = "#2cff8c";
      messageEl.textContent = "All alarms disabled! You hacked the entire system.";
    }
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

btnReset.addEventListener("click", () => loadLevel(currentLevelIndex));
btnNext.addEventListener("click", () => {
  if (currentLevelIndex < LEVELS.length - 1) {
    loadLevel(currentLevelIndex + 1);
  }
});

window.addEventListener("resize", () => traceLaser());

// Start game on Level 1
loadLevel(0);
