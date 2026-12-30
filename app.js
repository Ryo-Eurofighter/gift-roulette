(() => {
  'use strict';

  const TOTAL_GIFTS = 30;
  const STORAGE_KEY = 'gift-roulette-state-v1';
  const POINTER_ANGLE = -Math.PI / 2;

  const COLORS = {
    dark: '#153B2B',
    accent: '#2A6B4E',
    light: '#E2E7D9',
    gold: '#9E7B3B',
    inkLight: '#F4F5F0',
    inkDark: '#153B2B',
    bgMain: '#F4F5F0'
  };

  const els = {
    remainingCounter: document.getElementById('remaining-counter'),
    soundToggle: document.getElementById('sound-toggle'),
    wheelFrame: document.getElementById('wheel-frame'),
    wheelCanvas: document.getElementById('wheel-canvas'),
    emptyState: document.getElementById('empty-state'),
    spinForm: document.getElementById('spin-form'),
    participantInput: document.getElementById('participant-input'),
    inputError: document.getElementById('input-error'),
    spinButton: document.getElementById('spin-button'),
    resultsCount: document.getElementById('results-count'),
    resultsScroll: document.getElementById('results-scroll'),
    resultsEmpty: document.getElementById('results-empty'),
    resultsList: document.getElementById('results-list'),
    undoButton: document.getElementById('undo-button'),
    copyButton: document.getElementById('copy-button'),
    resetButton: document.getElementById('reset-button'),
    resultDialog: document.getElementById('result-dialog'),
    resultGiftNumber: document.getElementById('result-gift-number'),
    resultWinnerName: document.getElementById('result-winner-name'),
    resetDialog: document.getElementById('reset-dialog')
  };

  const ctx = els.wheelCanvas.getContext('2d');

  let state = loadState();
  let currentRotation = 0;
  let isSpinning = false;
  let lastTickSector = -1;
  let audioCtx = null;
  let copyResetTimer = null;

  function createInitialGifts() {
    return Array.from({ length: TOTAL_GIFTS }, (_, i) => i + 1);
  }

  function defaultState() {
    return {
      remaining: createInitialGifts(),
      results: [],
      soundEnabled: true
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);

      if (!Array.isArray(parsed.remaining) || !Array.isArray(parsed.results)) {
        return defaultState();
      }

      const validRemaining = [];
      const seen = new Set();
      for (const value of parsed.remaining) {
        const num = Number(value);
        if (Number.isInteger(num) && num >= 1 && num <= TOTAL_GIFTS && !seen.has(num)) {
          seen.add(num);
          validRemaining.push(num);
        }
      }

      const validResults = [];
      for (const item of parsed.results) {
        if (!item || typeof item.name !== 'string') continue;
        const gift = Number(item.gift);
        if (Number.isInteger(gift) && gift >= 1 && gift <= TOTAL_GIFTS && !seen.has(gift)) {
          seen.add(gift);
          validResults.push({
            name: item.name.trim(),
            gift
          });
        }
      }

      return {
        remaining: validRemaining.sort((a, b) => a - b),
        results: validResults,
        soundEnabled: parsed.soundEnabled !== false
      };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or privacy mode errors
    }
  }

  function randomInt(maxExclusive) {
    if (window.crypto && window.crypto.getRandomValues) {
      const array = new Uint32Array(1);
      window.crypto.getRandomValues(array);
      return array[0] % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function randomFloat() {
    if (window.crypto && window.crypto.getRandomValues) {
      const array = new Uint32Array(1);
      window.crypto.getRandomValues(array);
      return array[0] / 4294967296;
    }
    return Math.random();
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor) {
        audioCtx = new AudioContextCtor();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTick() {
    if (!state.soundEnabled || !audioCtx || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.022);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.028);
  }

  function getSectorColor(index, total) {
    if (total === 1) return COLORS.dark;
    if (total === 2) return index === 0 ? COLORS.dark : COLORS.light;

    const palette = [COLORS.dark, COLORS.accent, COLORS.light];
    if (index === total - 1 && total % 3 === 1) {
      return COLORS.accent;
    }
    return palette[index % palette.length];
  }

  function resizeCanvas() {
    const rect = els.wheelFrame.getBoundingClientRect();
    const size = Math.max(240, Math.round(rect.width));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetSize = Math.round(size * dpr);

    if (els.wheelCanvas.width !== targetSize || els.wheelCanvas.height !== targetSize) {
      els.wheelCanvas.width = targetSize;
      els.wheelCanvas.height = targetSize;
    }
  }

  function drawWheel() {
    const items = state.remaining;
    const count = items.length;
    if (count === 0) return;

    resizeCanvas();

    const width = els.wheelCanvas.width;
    const height = els.wheelCanvas.height;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(cx, cy) - Math.max(6, width * 0.012);
    const sliceAngle = (Math.PI * 2) / count;

    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(currentRotation);

    for (let i = 0; i < count; i += 1) {
      const start = i * sliceAngle;
      const end = start + sliceAngle;
      const fill = getSectorColor(i, count);
      const isLight = fill === COLORS.light;

      ctx.beginPath();
      if (count === 1) {
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
      } else {
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radius, start, end);
        ctx.closePath();
      }
      ctx.fillStyle = fill;
      ctx.fill();

      if (count > 1) {
        ctx.strokeStyle = COLORS.bgMain;
        ctx.lineWidth = Math.max(1.5, width * 0.0022);
        ctx.stroke();
      }

      // Draw gift number
      const mid = start + sliceAngle / 2;
      const textRadius = count === 1 ? 0 : radius * 0.76;
      const fontSize = count === 1
        ? radius * 0.42
        : count <= 6
          ? radius * 0.16
          : count <= 14
            ? radius * 0.115
            : count <= 22
              ? radius * 0.088
              : radius * 0.072;

      ctx.save();
      ctx.rotate(mid);
      ctx.translate(textRadius, 0);
      if (count === 1) {
        ctx.rotate(-currentRotation);
      } else {
        ctx.rotate(Math.PI / 2);
      }
      ctx.fillStyle = isLight ? COLORS.inkDark : COLORS.inkLight;
      ctx.font = `700 ${Math.round(fontSize)}px "Playfair Display", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(items[i]), 0, 1);
      ctx.restore();
    }

    // Outer crisp double ring (pine + brass foil)
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.dark;
    ctx.lineWidth = Math.max(2.5, width * 0.0044);
    ctx.stroke();

    const brassRingRadius = radius - Math.max(6, width * 0.011);
    ctx.beginPath();
    ctx.arc(0, 0, brassRingRadius, 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = Math.max(1.2, width * 0.002);
    ctx.stroke();

    // Small flat brass studs at sector dividers
    if (count > 1) {
      const studRadius = Math.max(2.2, width * 0.0042);
      for (let i = 0; i < count; i += 1) {
        const angle = i * sliceAngle;
        const sx = Math.cos(angle) * brassRingRadius;
        const sy = Math.sin(angle) * brassRingRadius;
        ctx.beginPath();
        ctx.arc(sx, sy, studRadius, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.gold;
        ctx.fill();
      }
    }

    // Flat center medallion with 8-point geometric star
    if (count > 1) {
      const hubRadius = Math.max(18, radius * 0.115);
      ctx.beginPath();
      ctx.arc(0, 0, hubRadius, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.dark;
      ctx.fill();
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = Math.max(2, width * 0.003);
      ctx.stroke();

      const outerR = hubRadius * 0.62;
      const innerR = hubRadius * 0.22;
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? outerR : innerR;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = COLORS.gold;
      ctx.fill();
    }

    ctx.restore();
  }

  function getSectorAtPointer(rotation, count) {
    if (count <= 0) return -1;
    const sliceAngle = (Math.PI * 2) / count;
    let normalized = (POINTER_ANGLE - rotation) % (Math.PI * 2);
    if (normalized < 0) normalized += Math.PI * 2;
    return Math.floor(normalized / sliceAngle) % count;
  }

  function updateUI() {
    const remainingCount = state.remaining.length;
    const doneCount = state.results.length;
    const isEmptyPool = remainingCount === 0;

    els.remainingCounter.textContent = `Осталось: ${remainingCount} из ${TOTAL_GIFTS}`;
    els.resultsCount.textContent = `${doneCount} / ${TOTAL_GIFTS}`;

    els.soundToggle.textContent = state.soundEnabled ? 'Звук: вкл' : 'Звук: выкл';
    els.soundToggle.setAttribute('aria-pressed', String(state.soundEnabled));

    els.wheelFrame.hidden = isEmptyPool;
    els.emptyState.hidden = !isEmptyPool;

    els.participantInput.disabled = isSpinning || isEmptyPool;
    updateSpinButtonState();

    els.undoButton.disabled = isSpinning || doneCount === 0;
    els.copyButton.disabled = doneCount === 0;
    els.resetButton.disabled = isSpinning || (doneCount === 0 && remainingCount === TOTAL_GIFTS);

    renderResults();

    if (!isEmptyPool) {
      drawWheel();
    }
  }

  function updateSpinButtonState() {
    const hasGifts = state.remaining.length > 0;
    els.spinButton.disabled = isSpinning || !hasGifts;
  }

  function renderResults() {
    els.resultsEmpty.hidden = state.results.length > 0;
    const fragment = document.createDocumentFragment();

    state.results.forEach((entry, index) => {
      const li = document.createElement('li');
      li.className = 'result-row';

      const order = document.createElement('span');
      order.className = 'result-order';
      order.textContent = String(index + 1);

      const name = document.createElement('span');
      name.className = 'result-name';
      name.textContent = entry.name;
      name.title = entry.name;

      const gift = document.createElement('span');
      gift.className = 'result-gift';
      gift.textContent = String(entry.gift);

      li.append(order, name, gift);
      fragment.appendChild(li);
    });

    els.resultsList.replaceChildren(fragment);
    els.resultsScroll.scrollTop = els.resultsScroll.scrollHeight;
  }

  function setInputError(message) {
    els.inputError.textContent = message;
    if (message) {
      els.participantInput.setAttribute('aria-invalid', 'true');
    } else {
      els.participantInput.removeAttribute('aria-invalid');
    }
  }

  function easeOutQuint(t) {
    return 1 - Math.pow(1 - t, 5);
  }

  function spin(participantName) {
    if (isSpinning || state.remaining.length === 0) return;

    ensureAudioContext();
    isSpinning = true;
    setInputError('');

    const pool = state.remaining;
    const count = pool.length;
    const targetIndex = randomInt(count);
    const winningGift = pool[targetIndex];
    const sliceAngle = (Math.PI * 2) / count;

    // Land strictly inside the sector (20%..80% from edges)
    const offsetWithinSlice = (0.2 + randomFloat() * 0.6) * sliceAngle;
    const desiredMod = POINTER_ANGLE - (targetIndex * sliceAngle + offsetWithinSlice);
    const twoPi = Math.PI * 2;
    let currentMod = currentRotation % twoPi;
    if (currentMod < 0) currentMod += twoPi;
    let targetMod = desiredMod % twoPi;
    if (targetMod < 0) targetMod += twoPi;

    let deltaMod = targetMod - currentMod;
    if (deltaMod < 0) deltaMod += twoPi;

    const extraTurns = count === 1 ? 3 : 5 + randomInt(3);
    const startRotation = currentRotation;
    const totalDelta = extraTurns * twoPi + deltaMod;
    const duration = count === 1 ? 4100 : 4600 + randomInt(900);
    const startTime = performance.now();

    lastTickSector = getSectorAtPointer(currentRotation, count);
    updateUI();

    function frame(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = easeOutQuint(progress);

      currentRotation = startRotation + totalDelta * eased;
      drawWheel();

      const currentSector = getSectorAtPointer(currentRotation, count);
      if (count > 1 && currentSector !== lastTickSector) {
        lastTickSector = currentSector;
        playTick();
      }

      if (progress < 1) {
        requestAnimationFrame(frame);
        return;
      }

      currentRotation = (startRotation + totalDelta) % twoPi;
      finishSpin(participantName, winningGift);
    }

    requestAnimationFrame(frame);
  }

  function finishSpin(participantName, winningGift) {
    // Save result immediately so refresh preserves it
    state.remaining = state.remaining.filter((num) => num !== winningGift);
    state.results.push({
      name: participantName,
      gift: winningGift
    });
    saveState();

    isSpinning = false;
    els.participantInput.value = '';
    currentRotation = currentRotation % (Math.PI * 2);

    els.resultGiftNumber.textContent = String(winningGift);
    els.resultWinnerName.textContent = participantName;

    updateUI();
    els.resultDialog.showModal();
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    if (isSpinning || state.remaining.length === 0) return;

    const name = els.participantInput.value.trim();
    if (!name) {
      setInputError('Введите имя участника');
      els.participantInput.focus();
      return;
    }

    spin(name);
  }

  function handleUndo() {
    if (isSpinning || state.results.length === 0) return;
    const last = state.results.pop();
    if (last && !state.remaining.includes(last.gift)) {
      state.remaining.push(last.gift);
      state.remaining.sort((a, b) => a - b);
    }
    currentRotation = 0;
    saveState();
    updateUI();
    els.participantInput.focus();
  }

  async function handleCopy() {
    if (state.results.length === 0) return;
    const lines = state.results.map((entry, idx) => `${idx + 1}. ${entry.name}: ${entry.gift}`);
    const text = lines.join('\n');

    let copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      textarea.remove();
    }

    if (copyResetTimer) clearTimeout(copyResetTimer);
    els.copyButton.textContent = copied ? 'Скопировано' : 'Не удалось';
    copyResetTimer = setTimeout(() => {
      els.copyButton.textContent = 'Скопировать';
    }, 1800);
  }

  function handleResetRequest() {
    if (isSpinning) return;
    if (state.results.length === 0 && state.remaining.length === TOTAL_GIFTS) return;
    els.resetDialog.showModal();
  }

  function setupDialogFallbacks() {
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (event, dialog) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (event) => {
        pressedOutside = isOutside(event, dialog);
      });
      dialog.addEventListener('pointerup', (event) => {
        if (pressedOutside && isOutside(event, dialog)) {
          dialog.close();
        }
      });
    }
  }

  // Event listeners
  els.spinForm.addEventListener('submit', handleFormSubmit);

  els.participantInput.addEventListener('input', () => {
    if (els.participantInput.value.trim().length > 0) {
      setInputError('');
    }
    updateSpinButtonState();
  });

  els.soundToggle.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    if (state.soundEnabled) {
      ensureAudioContext();
    }
    saveState();
    updateUI();
  });

  els.undoButton.addEventListener('click', handleUndo);
  els.copyButton.addEventListener('click', handleCopy);
  els.resetButton.addEventListener('click', handleResetRequest);

  els.resultDialog.addEventListener('close', () => {
    els.resultDialog.returnValue = '';
    if (state.remaining.length > 0) {
      els.participantInput.focus();
    }
  });

  els.resetDialog.addEventListener('close', () => {
    const choice = els.resetDialog.returnValue;
    els.resetDialog.returnValue = '';
    if (choice === 'confirm') {
      state = {
        remaining: createInitialGifts(),
        results: [],
        soundEnabled: state.soundEnabled
      };
      currentRotation = 0;
      setInputError('');
      saveState();
      updateUI();
      els.participantInput.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (state.remaining.length > 0) {
      drawWheel();
    }
  });

  function initSnow() {
    const canvas = document.getElementById('snow-canvas');
    if (!canvas) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const sCtx = canvas.getContext('2d');
    if (!sCtx) return;

    const stage = canvas.parentElement;
    let width = 0;
    let height = 0;
    const flakes = [];
    const FLAKE_COUNT = 34;

    function resizeSnow() {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function createFlake(randomY) {
      const isStar = Math.random() < 0.22;
      const isGold = Math.random() < 0.35;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10,
        r: isStar ? 2.6 + Math.random() * 1.4 : 1.4 + Math.random() * 1.8,
        speed: 0.35 + Math.random() * 0.55,
        drift: 0.18 + Math.random() * 0.28,
        phase: Math.random() * Math.PI * 2,
        isStar,
        color: isGold ? 'rgba(158, 123, 59, 0.26)' : 'rgba(21, 59, 43, 0.18)'
      };
    }

    resizeSnow();
    for (let i = 0; i < FLAKE_COUNT; i += 1) {
      flakes.push(createFlake(true));
    }

    function drawStarFlake(x, y, r, color) {
      sCtx.strokeStyle = color;
      sCtx.lineWidth = 1;
      sCtx.beginPath();
      for (let i = 0; i < 3; i += 1) {
        const a = (i * Math.PI) / 3;
        sCtx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
        sCtx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      sCtx.stroke();
    }

    let lastTime = performance.now();
    function tick(now) {
      const dt = Math.min((now - lastTime) / 16.67, 2.5);
      lastTime = now;

      sCtx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.phase += 0.012 * dt;
        f.y += f.speed * dt;
        f.x += Math.sin(f.phase) * f.drift * dt;

        if (f.y > height + 10) {
          flakes[i] = createFlake(false);
          continue;
        }
        if (f.x < -10) f.x = width + 8;
        if (f.x > width + 10) f.x = -8;

        if (f.isStar) {
          drawStarFlake(f.x, f.y, f.r, f.color);
        } else {
          sCtx.fillStyle = f.color;
          sCtx.beginPath();
          sCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          sCtx.fill();
        }
      }

      requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resizeSnow);
    requestAnimationFrame(tick);
  }

  setupDialogFallbacks();
  updateUI();
  initSnow();
})();
