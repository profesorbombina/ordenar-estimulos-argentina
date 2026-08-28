const DEFAULT_ITEMS = [
  "TA-PE-LO = TAPELO",
  "CA-SA = CASA",
  "MA-NO = MANO",
  "PE-LO-TA = PELOTA",
  "SO-PA = SOPA",
  "LA-PI-Z = LAPIZ",
  "ME-SA = MESA",
  "PA-TO = PATO",
  "LO-BO = LOBO",
  "RA-TO-N = RATON"
];

const SESSION_KEY = "ordenarEstimulosArgentinaUltimaSesion";
const TILE_COLORS = ["#e44949", "#3dbb55", "#4d64dc", "#f0b429", "#28a4a8", "#c35ce8"];
const TYPOGRAPHY_LABELS = {
  uppercase: "Imprenta mayuscula",
  lowercase: "Imprenta minuscula",
  cursive: "Cursiva"
};

const elements = {
  setupPanel: document.querySelector("#setupPanel"),
  activityPanel: document.querySelector("#activityPanel"),
  resultsPanel: document.querySelector("#resultsPanel"),
  activityForm: document.querySelector("#activityForm"),
  patientName: document.querySelector("#patientName"),
  itemCount: document.querySelector("#itemCount"),
  minutes: document.querySelector("#minutes"),
  seconds: document.querySelector("#seconds"),
  typography: document.querySelector("#typography"),
  activityList: document.querySelector("#activityList"),
  activityHint: document.querySelector("#activityHint"),
  recordText: document.querySelector("#recordText"),
  nameText: document.querySelector("#nameText"),
  timerText: document.querySelector("#timerText"),
  progressText: document.querySelector("#progressText"),
  correctText: document.querySelector("#correctText"),
  incorrectText: document.querySelector("#incorrectText"),
  roundLabel: document.querySelector("#roundLabel"),
  targetHint: document.querySelector("#targetHint"),
  tileBank: document.querySelector("#tileBank"),
  dropBoard: document.querySelector("#dropBoard"),
  actionFeedback: document.querySelector("#actionFeedback"),
  clearButton: document.querySelector("#clearButton"),
  checkButton: document.querySelector("#checkButton"),
  summaryText: document.querySelector("#summaryText"),
  metricsGrid: document.querySelector("#metricsGrid"),
  playAgainButton: document.querySelector("#playAgainButton")
};

const state = {
  patientName: "Paciente",
  items: [],
  expectedItems: 10,
  currentIndex: 0,
  correct: 0,
  incorrect: 0,
  durationSeconds: 120,
  typography: "uppercase",
  startedAt: 0,
  timerId: null,
  isRunning: false
};

let audioContext = null;
let pointerDrag = null;

function parseActivities(rawText) {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(parseActivityLine)
    .filter(Boolean);
}

function parseActivityLine(line) {
  const parts = line.split("=");
  const left = parts[0] ? parts[0].trim() : "";
  const right = parts[1] ? parts.slice(1).join("=").trim() : "";
  const tiles = left.split("-").map((tile) => tile.trim()).filter(Boolean);
  const answer = normalizeAnswer(right || tiles.join(""));

  if (tiles.length < 2 || !answer) {
    return null;
  }

  return {
    tiles,
    answer,
    label: right || tiles.join("")
  };
}

function normalizeAnswer(value) {
  return String(value).replace(/\s+/g, "").toUpperCase();
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function readSettings(form) {
  const formData = new FormData(form);
  const patientName = String(formData.get("patientName") || "").trim() || "Paciente";
  const expectedItems = Number(formData.get("itemCount"));
  const minutes = Number(formData.get("minutes"));
  const seconds = Number(formData.get("seconds"));
  const typography = String(formData.get("typography") || "uppercase");
  const durationSeconds = minutes * 60 + seconds;
  const items = parseActivities(String(formData.get("activityList") || ""));

  if (!Number.isInteger(expectedItems) || expectedItems < 1 || expectedItems > 40) {
    setActivityHint("Elegi una cantidad entre 1 y 40 palabras.", true);
    elements.itemCount.focus();
    return null;
  }

  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 30) {
    setActivityHint("Los minutos deben estar entre 0 y 30.", true);
    elements.minutes.focus();
    return null;
  }

  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 59) {
    setActivityHint("Los segundos deben estar entre 0 y 59.", true);
    elements.seconds.focus();
    return null;
  }

  if (durationSeconds < 1) {
    setActivityHint("Configura un tiempo mayor a 0 segundos.", true);
    elements.seconds.focus();
    return null;
  }

  if (!Object.hasOwn(TYPOGRAPHY_LABELS, typography)) {
    setActivityHint("Selecciona una tipografia valida.", true);
    elements.typography.focus();
    return null;
  }

  if (items.length < expectedItems) {
    const missing = expectedItems - items.length;
    setActivityHint(`Faltan ${missing} actividades validas para iniciar.`, true);
    elements.activityList.focus();
    return null;
  }

  return {
    patientName,
    expectedItems,
    durationSeconds,
    typography,
    items: shuffle(items).slice(0, expectedItems)
  };
}

function setActivityHint(message, isError = false) {
  elements.activityHint.textContent = message;
  elements.activityHint.classList.toggle("is-error", isError);
}

function showPanel(panelName) {
  elements.setupPanel.classList.toggle("hidden", panelName !== "setup");
  elements.activityPanel.classList.toggle("hidden", panelName !== "activity");
  elements.resultsPanel.classList.toggle("hidden", panelName !== "results");
}

function resetActivity(settings = {}) {
  clearTimer();
  Object.assign(state, {
    patientName: settings.patientName || "Paciente",
    items: settings.items || parseActivities(DEFAULT_ITEMS.join("\n")),
    expectedItems: settings.expectedItems || 10,
    currentIndex: 0,
    correct: 0,
    incorrect: 0,
    durationSeconds: settings.durationSeconds || 120,
    typography: settings.typography || "uppercase",
    startedAt: 0,
    timerId: null,
    isRunning: false
  });
}

function formatTime(totalSeconds) {
  const safeSeconds = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function getCompletedCount() {
  return state.correct + state.incorrect;
}

function getRemainingSeconds() {
  if (!state.isRunning) {
    return state.durationSeconds;
  }

  return state.durationSeconds - (performance.now() - state.startedAt) / 1000;
}

function renderActivity() {
  const completed = getCompletedCount();
  const item = state.items[state.currentIndex];

  elements.nameText.textContent = state.patientName;
  elements.progressText.textContent = `${completed}/${state.expectedItems}`;
  elements.correctText.textContent = `${state.correct}`;
  elements.incorrectText.textContent = `${state.incorrect}`;
  elements.timerText.textContent = formatTime(getRemainingSeconds());
  elements.activityPanel.dataset.typography = state.typography;

  if (!item) {
    return;
  }

  elements.roundLabel.textContent = `Palabra ${state.currentIndex + 1} de ${state.expectedItems}`;
  elements.targetHint.textContent = `${item.tiles.length} fichas`;
  renderBoard(item);
}

function renderBoard(item) {
  elements.tileBank.innerHTML = "";
  elements.dropBoard.innerHTML = "";
  shuffle(item.tiles).forEach((tileText, index) => {
    elements.tileBank.appendChild(createTile(tileText, index));
  });

  item.tiles.forEach((_, index) => {
    const slot = document.createElement("div");
    slot.className = "slot";
    slot.dataset.slotIndex = String(index);
    slot.textContent = index + 1;
    slot.addEventListener("dragover", handleDragOver);
    slot.addEventListener("dragleave", handleDragLeave);
    slot.addEventListener("drop", handleDrop);
    elements.dropBoard.appendChild(slot);
  });

  elements.tileBank.addEventListener("dragover", handleDragOver);
  elements.tileBank.addEventListener("dragleave", handleDragLeave);
  elements.tileBank.addEventListener("drop", handleDrop);
}

function createTile(text, index) {
  const tile = document.createElement("button");
  tile.className = "tile";
  tile.type = "button";
  tile.draggable = false;
  tile.textContent = formatStimulusText(text);
  tile.dataset.rawText = text;
  tile.id = `tile-${state.currentIndex}-${index}-${crypto.randomUUID()}`;
  tile.style.setProperty("--tile-color", TILE_COLORS[index % TILE_COLORS.length]);
  tile.addEventListener("dragstart", handleDragStart);
  tile.addEventListener("dragend", handleDragEnd);
  tile.addEventListener("pointerdown", startPointerDrag);
  tile.addEventListener("pointermove", movePointerDrag);
  tile.addEventListener("pointerup", endPointerDrag);
  tile.addEventListener("pointercancel", cancelPointerDrag);
  return tile;
}

function formatStimulusText(text) {
  if (state.typography === "lowercase" || state.typography === "cursive") {
    return String(text).toLowerCase();
  }

  return String(text).toUpperCase();
}

function startPointerDrag(event) {
  if (!state.isRunning || (event.pointerType === "mouse" && event.button !== 0)) {
    return;
  }

  unlockAudio();
  event.preventDefault();
  if (pointerDrag) {
    resetPointerTile(pointerDrag.tile);
  }
  const tile = event.currentTarget;
  const rect = tile.getBoundingClientRect();
  pointerDrag = {
    tile,
    pointerId: event.pointerId,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    width: rect.width,
    height: rect.height
  };
  tile.setPointerCapture(event.pointerId);
  tile.classList.add("is-pointer-dragging");
  tile.style.width = `${rect.width}px`;
  tile.style.height = `${rect.height}px`;
  moveTileToPointer(event.clientX, event.clientY);
  document.addEventListener("pointermove", movePointerDrag);
  document.addEventListener("pointerup", endPointerDrag);
  document.addEventListener("pointercancel", cancelPointerDrag);
}

function movePointerDrag(event) {
  if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) {
    return;
  }

  event.preventDefault();
  moveTileToPointer(event.clientX, event.clientY);
  updateHoveredSlot(event.clientX, event.clientY);
}

function endPointerDrag(event) {
  if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) {
    return;
  }

  event.preventDefault();
  const drag = pointerDrag;
  const target = getDropTarget(event.clientX, event.clientY);
  resetPointerTile(drag.tile);
  pointerDrag = null;
  placeTile(drag.tile, target);
  clearHoveredSlots();
  removePointerListeners();
}

function cancelPointerDrag(event) {
  if (!pointerDrag || pointerDrag.pointerId !== event.pointerId) {
    return;
  }

  resetPointerTile(pointerDrag.tile);
  pointerDrag = null;
  refreshSlotLabels();
  clearHoveredSlots();
  removePointerListeners();
}

function removePointerListeners() {
  document.removeEventListener("pointermove", movePointerDrag);
  document.removeEventListener("pointerup", endPointerDrag);
  document.removeEventListener("pointercancel", cancelPointerDrag);
}

function moveTileToPointer(clientX, clientY) {
  if (!pointerDrag) {
    return;
  }

  pointerDrag.tile.style.left = `${clientX - pointerDrag.offsetX}px`;
  pointerDrag.tile.style.top = `${clientY - pointerDrag.offsetY}px`;
}

function getDropTarget(clientX, clientY) {
  if (!pointerDrag) {
    return null;
  }

  pointerDrag.tile.style.visibility = "hidden";
  const element = document.elementFromPoint(clientX, clientY);
  pointerDrag.tile.style.visibility = "";
  return element ? element.closest(".slot, .tile-bank") : null;
}

function resetPointerTile(tile) {
  tile.classList.remove("is-pointer-dragging");
  tile.style.removeProperty("width");
  tile.style.removeProperty("height");
  tile.style.removeProperty("left");
  tile.style.removeProperty("top");
}

function updateHoveredSlot(clientX, clientY) {
  clearHoveredSlots();
  const target = getDropTarget(clientX, clientY);
  if (target && target.classList.contains("slot")) {
    target.classList.add("is-hovered");
  }
}

function clearHoveredSlots() {
  document.querySelectorAll(".slot.is-hovered").forEach((slot) => slot.classList.remove("is-hovered"));
}

function handleDragStart(event) {
  event.currentTarget.classList.add("is-dragging");
  event.dataTransfer.setData("text/plain", event.currentTarget.id);
  event.dataTransfer.effectAllowed = "move";
}

function handleDragEnd(event) {
  event.currentTarget.classList.remove("is-dragging");
  document.querySelectorAll(".slot.is-hovered").forEach((slot) => slot.classList.remove("is-hovered"));
}

function handleDragOver(event) {
  event.preventDefault();
  if (event.currentTarget.classList.contains("slot")) {
    event.currentTarget.classList.add("is-hovered");
  }
}

function handleDragLeave(event) {
  event.currentTarget.classList.remove("is-hovered");
}

function handleDrop(event) {
  event.preventDefault();
  const tileId = event.dataTransfer.getData("text/plain");
  const tile = document.getElementById(tileId);

  if (!tile) {
    return;
  }

  placeTile(tile, event.currentTarget);
}

function placeTile(tile, target) {
  if (!target) {
    refreshSlotLabels();
    return;
  }

  target.classList.remove("is-hovered");

  if (target.classList.contains("slot")) {
    const oldTile = target.querySelector(".tile");
    if (oldTile) {
      elements.tileBank.appendChild(oldTile);
    }
    target.textContent = "";
    target.appendChild(tile);
    return;
  }

  elements.tileBank.appendChild(tile);
  refreshSlotLabels();
}

function getCurrentAnswer() {
  return [...elements.dropBoard.querySelectorAll(".slot")]
    .map((slot) => {
      const tile = slot.querySelector(".tile");
      return tile ? tile.dataset.rawText || tile.textContent : "";
    })
    .join("");
}

function checkCurrentAnswer() {
  if (!state.isRunning) {
    return;
  }

  const item = state.items[state.currentIndex];
  const filledSlots = elements.dropBoard.querySelectorAll(".slot .tile").length;

  if (filledSlots < item.tiles.length) {
    showActionFeedback("Completa todas las casillas.", false);
    playErrorSound();
    return;
  }

  const isCorrect = normalizeAnswer(getCurrentAnswer()) === item.answer;

  if (isCorrect) {
    state.correct += 1;
    showActionFeedback("Muy bien, palabra correcta.", true);
    playApplauseSound();
  } else {
    state.incorrect += 1;
    showActionFeedback(`No coincide. Era: ${item.label}`, false);
    playErrorSound();
  }

  state.currentIndex += 1;

  if (getCompletedCount() >= state.expectedItems) {
    window.setTimeout(() => finishActivity("completed"), 650);
    return;
  }

  window.setTimeout(() => {
    renderActivity();
    showActionFeedback("Arrastra con el dedo o clic izquierdo del mouse.", false, true);
  }, 650);
}

function clearSlots() {
  [...elements.dropBoard.querySelectorAll(".slot .tile")].forEach((tile) => {
    elements.tileBank.appendChild(tile);
  });
  refreshSlotLabels();
}

function refreshSlotLabels() {
  [...elements.dropBoard.querySelectorAll(".slot")].forEach((slot, index) => {
    if (!slot.querySelector(".tile")) {
      slot.textContent = index + 1;
    }
  });
}

function showActionFeedback(message, isCorrect, neutral = false) {
  elements.actionFeedback.textContent = message;
  elements.actionFeedback.className = neutral
    ? "action-feedback"
    : `action-feedback ${isCorrect ? "is-correct" : "is-incorrect"}`;
}

function startActivity(event) {
  event.preventDefault();
  const settings = readSettings(event.currentTarget);

  if (!settings) {
    return;
  }

  unlockAudio();
  resetActivity(settings);
  showPanel("activity");
  state.isRunning = true;
  state.startedAt = performance.now();
  renderActivity();
  showActionFeedback("Arrastra con el dedo o clic izquierdo del mouse.", false, true);
  state.timerId = window.setInterval(updateTimer, 150);
}

function updateTimer() {
  elements.timerText.textContent = formatTime(getRemainingSeconds());

  if (getRemainingSeconds() <= 0) {
    finishActivity("time");
  }
}

function finishActivity(reason) {
  if (!state.isRunning && reason !== "manual") {
    return;
  }

  state.isRunning = false;
  clearTimer();
  const metrics = calculateMetrics(reason);
  saveSession(metrics);
  renderResults(metrics);
  showPanel("results");
}

function clearTimer() {
  if (state.timerId) {
    window.clearInterval(state.timerId);
  }
  state.timerId = null;
}

function calculateMetrics(reason) {
  const completed = getCompletedCount();
  const expected = state.expectedItems;
  const elapsedSeconds = Math.min(
    state.durationSeconds,
    Math.max(0, (performance.now() - state.startedAt) / 1000)
  );

  return {
    patientName: state.patientName,
    expected,
    completed,
    correct: state.correct,
    incorrect: state.incorrect,
    pending: Math.max(0, expected - completed),
    accuracy: completed === 0 ? 0 : (state.correct / completed) * 100,
    completionPercentage: (state.correct / expected) * 100,
    durationSeconds: state.durationSeconds,
    typography: state.typography,
    elapsedSeconds,
    reason
  };
}

function renderResults(metrics) {
  const finishedByTime = metrics.reason === "time";
  elements.summaryText.textContent = finishedByTime
    ? `Tiempo cumplido para ${metrics.patientName}`
    : `Actividad completada por ${metrics.patientName}`;

  elements.metricsGrid.innerHTML = [
    ["Paciente", metrics.patientName],
    ["Tiempo configurado", formatTime(metrics.durationSeconds)],
    ["Tiempo usado", formatTime(metrics.elapsedSeconds)],
    ["Tipografia", TYPOGRAPHY_LABELS[metrics.typography] || "Imprenta mayuscula"],
    ["Actividades", `${metrics.expected}`],
    ["Ordenadas", `${metrics.completed}`],
    ["Correctas", `${metrics.correct}`],
    ["Errores", `${metrics.incorrect}`],
    ["Pendientes", `${metrics.pending}`],
    ["Precision", `${metrics.accuracy.toFixed(1)}%`],
    ["Porcentaje correcto total", `${metrics.completionPercentage.toFixed(1)}%`]
  ]
    .map(([label, value]) => `
      <div class="metric">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
      </div>
    `)
    .join("");
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function saveSession(metrics) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    patientName: metrics.patientName,
    correct: metrics.correct,
    expected: metrics.expected,
    date: new Date().toISOString()
  }));
}

function loadSession() {
  try {
    const rawSession = localStorage.getItem(SESSION_KEY);
    return rawSession ? JSON.parse(rawSession) : null;
  } catch {
    return null;
  }
}

function renderRecord() {
  const session = loadSession();
  elements.recordText.textContent = session
    ? `Ultima sesion: ${session.patientName} - ${session.correct}/${session.expected} correctas`
    : "Sin sesiones registradas en este navegador";
}

function updateActivityHint() {
  const expected = Number(elements.itemCount.value) || 1;
  const loaded = parseActivities(elements.activityList.value).length;
  setActivityHint(`Actividades validas: ${loaded}. Necesarias: ${expected}.`, loaded < expected);
}

function returnToSetup() {
  resetActivity();
  renderRecord();
  showPanel("setup");
  elements.patientName.focus();
}

function unlockAudio() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }

  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
}

function playTone(frequency, startTime, duration, type = "sine", gainValue = 0.08) {
  if (!audioContext) {
    return;
  }

  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startTime);
  gain.gain.setValueAtTime(gainValue, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration);
}

function playApplauseSound() {
  unlockAudio();
  const now = audioContext.currentTime;
  [620, 780, 930, 1180].forEach((frequency, index) => {
    playTone(frequency, now + index * 0.08, 0.16, "triangle", 0.09);
  });
  for (let index = 0; index < 10; index += 1) {
    playTone(1400 + Math.random() * 900, now + index * 0.035, 0.045, "square", 0.025);
  }
}

function playErrorSound() {
  unlockAudio();
  const now = audioContext.currentTime;
  playTone(210, now, 0.18, "sawtooth", 0.08);
  playTone(145, now + 0.15, 0.22, "sawtooth", 0.07);
}

function init() {
  elements.activityList.value = DEFAULT_ITEMS.join("\n");
  renderRecord();
  resetActivity();
  elements.activityForm.addEventListener("submit", startActivity);
  elements.itemCount.addEventListener("input", updateActivityHint);
  elements.activityList.addEventListener("input", updateActivityHint);
  elements.checkButton.addEventListener("click", checkCurrentAnswer);
  elements.clearButton.addEventListener("click", clearSlots);
  elements.playAgainButton.addEventListener("click", returnToSetup);
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  updateActivityHint();
}

init();
