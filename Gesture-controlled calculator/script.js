// ---------------------------------------------------------
// Calculator logic
// ---------------------------------------------------------
const display = document.getElementById('display');
const historyEl = document.getElementById('history');

let current = '0';      // what's being typed
let previous = null;    // the number before the operator
let operator = null;    // + - * /
let justEvaluated = false;

function updateScreen() {
  display.textContent = current;
}

function typeNumber(value) {
  if (justEvaluated) {
    current = '0';
    justEvaluated = false;
  }
  if (value === '.' && current.includes('.')) return;
  if (current === '0' && value !== '.') {
    current = value;
  } else {
    current += value;
  }
  updateScreen();
}

function chooseOperator(op) {
  // if there's already a pending operation, finish it first (so 2 + 3 + ... works)
  if (operator && !justEvaluated && previous !== null) {
    calculate();
  }
  previous = current;
  operator = op;
  justEvaluated = false;
  historyEl.textContent = previous + ' ' + symbolFor(op);
  current = '0';
  updateScreen();
}

function calculate() {
  if (operator === null || previous === null) return;

  const a = parseFloat(previous);
  const b = parseFloat(current);
  let result;

  switch (operator) {
    case '+': result = a + b; break;
    case '-': result = a - b; break;
    case '*': result = a * b; break;
    case '/':
      if (b === 0) {
        current = "Can't divide by 0";
        previous = null;
        operator = null;
        historyEl.textContent = '';
        justEvaluated = true;
        updateScreen();
        return;
      }
      result = a / b;
      break;
  }

  historyEl.textContent = previous + ' ' + symbolFor(operator) + ' ' + current + ' =';
  // toFixed stops things like 0.1 + 0.2 showing 0.30000000000000004
  current = String(parseFloat(result.toFixed(10)));
  previous = null;
  operator = null;
  justEvaluated = true;
  updateScreen();
}

function clearAll() {
  current = '0';
  previous = null;
  operator = null;
  justEvaluated = false;
  historyEl.textContent = '';
  updateScreen();
}

function deleteLast() {
  if (justEvaluated) return;
  current = current.length > 1 ? current.slice(0, -1) : '0';
  updateScreen();
}

function symbolFor(op) {
  return { '+': '+', '-': '−', '*': '×', '/': '÷' }[op];
}

// one click handler for every button, so mouse and hand both use it
document.querySelector('.keys').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;

  if (btn.dataset.num !== undefined) typeNumber(btn.dataset.num);
  else if (btn.dataset.op) chooseOperator(btn.dataset.op);
  else if (btn.dataset.action === 'equals') calculate();
  else if (btn.dataset.action === 'clear') clearAll();
  else if (btn.dataset.action === 'delete') deleteLast();
});


// ---------------------------------------------------------
// Hand tracking
// ---------------------------------------------------------
const video = document.getElementById('video');
const cursor = document.getElementById('cursor');
const statusEl = document.getElementById('status');
const startBtn = document.getElementById('start-btn');

let hands;
let cursorX = window.innerWidth / 2;
let cursorY = window.innerHeight / 2;
let pinching = false;
let hoveredKey = null;

// MediaPipe gives 21 points per hand. Landmark 4 = thumb tip, 8 = index tip,
// 0 = wrist, 9 = base of the middle finger (used to measure hand size).
function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(n, min, max) {
  return Math.min(Math.max(n, min), max);
}

function onResults(results) {
  const landmarks = results.multiHandLandmarks && results.multiHandLandmarks[0];

  if (!landmarks) {
    cursor.style.display = 'none';
    setHovered(null);
    pinching = false;
    statusEl.textContent = 'No hand found';
    return;
  }
  statusEl.textContent = 'Hand found';

  const thumb = landmarks[4];
  const index = landmarks[8];

  // Aim with the point halfway between thumb and index tip. It barely moves
  // when you pinch, so you don't miss the key you were aiming at.
  const midX = (thumb.x + index.x) / 2;
  const midY = (thumb.y + index.y) / 2;

  // Only use the middle part of the camera image, otherwise the screen
  // edges are too hard to reach. Flip x because the video is mirrored.
  const nx = clamp((0.9 - midX) / 0.8, 0, 1);
  const ny = clamp((midY - 0.1) / 0.8, 0, 1);

  // smooth it a bit so the cursor doesn't shake
  cursorX += (nx * window.innerWidth - cursorX) * 0.35;
  cursorY += (ny * window.innerHeight - cursorY) * 0.35;

  cursor.style.display = 'block';
  cursor.style.left = cursorX + 'px';
  cursor.style.top = cursorY + 'px';

  // which key is under the cursor?
  const under = document.elementFromPoint(cursorX, cursorY);
  setHovered(under ? under.closest('.key') : null);

  // pinch = thumb and index close together, compared to the size of the hand
  const handSize = distance(landmarks[0], landmarks[9]);
  const ratio = distance(thumb, index) / handSize;

  // two thresholds so it doesn't flicker between pinched / not pinched
  if (!pinching && ratio < 0.3) {
    pinching = true;
    cursor.classList.add('pinching');
    pressHovered();
  } else if (pinching && ratio > 0.45) {
    pinching = false;
    cursor.classList.remove('pinching');
  }
}

function setHovered(key) {
  if (key === hoveredKey) return;
  if (hoveredKey) hoveredKey.classList.remove('hand-hover');
  hoveredKey = key;
  if (hoveredKey) hoveredKey.classList.add('hand-hover');
}

function pressHovered() {
  if (!hoveredKey) return;
  const key = hoveredKey;
  key.classList.add('pressed');
  setTimeout(() => key.classList.remove('pressed'), 120);
  key.click();
}

async function startCamera() {
  startBtn.disabled = true;
  statusEl.textContent = 'Starting camera...';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480 }
    });
    video.srcObject = stream;
    await video.play();

    hands = new Hands({
      locateFile: (file) => 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/' + file
    });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.6
    });
    hands.onResults(onResults);

    statusEl.textContent = 'Loading hand model...';
    trackLoop();
  } catch (err) {
    console.error(err);
    statusEl.textContent = 'Could not start the camera. Check permission and use localhost.';
    startBtn.disabled = false;
  }
}

async function trackLoop() {
  await hands.send({ image: video });
  requestAnimationFrame(trackLoop);
}

startBtn.addEventListener('click', startCamera);
