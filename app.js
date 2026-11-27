// Conditional Popover polyfill for older browsers (per modern-web-guidance navbar)
if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
  import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
}

// 1. Responsive Site Navigation: measure inline fit vs collapsed popover without fixed pixel breakpoints
function initSiteNav() {
  const header = document.querySelector(".site-header");
  const inner = header?.querySelector(".header-inner");
  const menu = document.getElementById("site-menu");
  if (!header || !inner || !menu) return;

  let lastCollapsedWidth = 0;

  const syncLayout = () => {
    const isCurrentlyWide = header.classList.contains("is-wide");
    const currentWidth = header.clientWidth;

    if (!isCurrentlyWide && currentWidth <= lastCollapsedWidth && lastCollapsedWidth > 0) {
      return;
    }

    const wasOpen = menu.matches(":popover-open, .\\:popover-open");
    header.classList.add("is-measuring", "is-wide");
    const fitsInline = inner.scrollWidth <= inner.clientWidth;

    if (fitsInline) {
      menu.removeAttribute("popover");
      lastCollapsedWidth = 0;
    } else {
      header.classList.remove("is-wide");
      menu.setAttribute("popover", "auto");
      lastCollapsedWidth = currentWidth;
      if (wasOpen && typeof menu.showPopover === "function") {
        try {
          menu.showPopover();
        } catch {
          // Ignore if polyfill is still initializing
        }
      }
    }

    requestAnimationFrame(() => {
      header.classList.remove("is-measuring");
    });
  };

  const ro = new ResizeObserver(syncLayout);
  ro.observe(header);
  ro.observe(menu);
  syncLayout();

  // Close mobile popover when clicking an in-page hash link
  menu.addEventListener("click", (event) => {
    const link = event.target.closest("a[href^='#']");
    if (link && menu.hasAttribute("popover") && typeof menu.hidePopover === "function") {
      try {
        menu.hidePopover();
      } catch {
        // Ignore if already closed
      }
    }
  });
}

// 2. Interactive Quaver v2.0 Pocket Practice Console + Web Audio Synth Preview
function initPracticeConsole() {
  const consoleEl = document.getElementById("practice-console");
  if (!consoleEl) return;

  const waveformHost = document.getElementById("waveform-bars");
  const pitchSlider = document.getElementById("pitch-slider");
  const centsSlider = document.getElementById("cents-slider");
  const tempoSlider = document.getElementById("tempo-slider");
  const pitchReadout = document.getElementById("lcd-pitch");
  const tempoReadout = document.getElementById("lcd-tempo");
  const memoryBadge = document.getElementById("memory-badge");
  const exportPreview = document.getElementById("export-preview");
  const auditionBtn = document.getElementById("audition-btn");
  const auditionLabel = document.getElementById("audition-label");
  const loopToggle = document.getElementById("loop-toggle");
  const loopWindow = document.getElementById("loop-window");
  const loopPinA = document.getElementById("loop-pin-a");
  const loopPinB = document.getElementById("loop-pin-b");
  const studioBlocks = consoleEl.querySelectorAll(".studio-only-block");
  const editionBtns = consoleEl.querySelectorAll("[data-set-edition]");
  const presetBtns = consoleEl.querySelectorAll("[data-preset-st]");
  const cueBtns = consoleEl.querySelectorAll("[data-cue-index]");
  const modeBtns = consoleEl.querySelectorAll("[data-listen-mode]");

  // Deterministic realistic song envelope (36 bars)
  const peaks = [
    24, 38, 52, 46, 64, 72, 58, 49, 68, 84, 92, 78,
    88, 96, 85, 74, 91, 98, 86, 79, 66, 74, 89, 94,
    82, 71, 63, 77, 88, 76, 62, 54, 48, 39, 31, 22,
  ];
  const LOOP_START = 10;
  const LOOP_END = 23;

  const state = {
    edition: "studio",
    semitones: -2,
    cents: 0,
    tempo: 0.85,
    loopEnabled: true,
    listeningMode: "Backing",
    playhead: 12,
    isPlaying: false,
  };

  // Build PCM waveform bars once
  const barEls = peaks.map((peak, idx) => {
    const bar = document.createElement("span");
    bar.className = "wave-bar";
    bar.style.setProperty("--peak", `${peak}%`);
    bar.dataset.index = String(idx);
    waveformHost.appendChild(bar);
    return bar;
  });

  const updateRangeProgressFallback = (input) => {
    if (!input || CSS.supports("accent-color", "auto")) return;
    const min = Number(input.min);
    const max = Number(input.max);
    const val = Number(input.value);
    const pct = ((val - min) / (max - min)) * 100;
    input.style.setProperty("--progress", `${pct}%`);
  };

  const formatSigned = (num, unit) => `${num > 0 ? "+" : ""}${num} ${unit}`;

  const renderState = () => {
    consoleEl.dataset.edition = state.edition;
    const isStudio = state.edition === "studio";

    editionBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.setEdition === state.edition));
    });

    studioBlocks.forEach((el) => {
      el.hidden = !isStudio;
    });

    const effectiveCents = isStudio ? state.cents : 0;
    const stText = formatSigned(state.semitones, "ST");
    const centsText = isStudio && effectiveCents !== 0
      ? ` ${effectiveCents > 0 ? "+" : ""}${effectiveCents}\u00A2`
      : "";
    pitchReadout.textContent = `${stText}${centsText}`;
    tempoReadout.textContent = `${state.tempo.toFixed(2)}x`;

    memoryBadge.textContent = isStudio ? "Session saved" : "Recent tracks";

    loopToggle.setAttribute("aria-pressed", String(state.loopEnabled));
    loopToggle.querySelector("span").textContent = state.loopEnabled ? "A-B Loop On" : "A-B Loop Off";
    loopWindow.hidden = !state.loopEnabled;
    loopPinA.hidden = !state.loopEnabled;
    loopPinB.hidden = !state.loopEnabled;

    presetBtns.forEach((btn) => {
      const targetSt = Number(btn.dataset.presetSt);
      btn.setAttribute("aria-pressed", String(state.semitones === targetSt && effectiveCents === 0));
    });

    modeBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.listenMode === state.listeningMode));
    });

    const scopeSlug = state.loopEnabled ? "clip_0105-0142" : "full";
    const stSlug = `${state.semitones >= 0 ? "+" : ""}${state.semitones}st`;
    const tempoSlug = `${Math.round(state.tempo * 100)}pct`;
    const modeSlug = state.listeningMode.toLowerCase();
    exportPreview.textContent = `Export: midnight_${stSlug}_${tempoSlug}_${modeSlug}_${scopeSlug}.m4a`;

    barEls.forEach((bar, idx) => {
      const inLoop = state.loopEnabled && idx >= LOOP_START && idx <= LOOP_END;
      bar.classList.toggle("is-in-loop", inLoop && idx > state.playhead);
      bar.classList.toggle("is-played", idx <= state.playhead);
    });

    updateRangeProgressFallback(pitchSlider);
    updateRangeProgressFallback(centsSlider);
    updateRangeProgressFallback(tempoSlider);
  };

  // Lightweight Web Audio API groove audition (zero external files)
  let audioCtx = null;
  let stepTimer = null;
  let chordStep = 0;
  // Warm Cmaj9 -> Am9 -> Fmaj7 -> G6 practice progression (MIDI notes)
  const progression = [
    [48, 60, 64, 67, 71],
    [45, 57, 60, 64, 67],
    [41, 53, 57, 60, 64],
    [43, 55, 59, 62, 64],
  ];

  const triggerStep = () => {
    if (!audioCtx || !state.isPlaying) return;
    const now = audioCtx.currentTime;
    const effectiveCents = state.edition === "studio" ? state.cents : 0;
    const totalSemitones = state.semitones + effectiveCents / 100;
    const activeMode = state.edition === "studio" ? state.listeningMode : "Original";
    const chord = progression[Math.floor(chordStep / 4) % progression.length];
    const beatInBar = chordStep % 4;

    const filter = audioCtx.createBiquadFilter();
    if (activeMode === "Bass") {
      filter.type = "lowpass";
      filter.frequency.value = 340;
    } else if (activeMode === "Vocals") {
      filter.type = "bandpass";
      filter.frequency.value = 1100;
      filter.Q.value = 1.2;
    } else if (activeMode === "Backing") {
      filter.type = "lowshelf";
      filter.frequency.value = 260;
      filter.gain.value = 3.5;
    } else {
      filter.type = "lowpass";
      filter.frequency.value = 3200;
    }

    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.42 / state.tempo);
    filter.connect(master);
    master.connect(audioCtx.destination);

    // Bass root + arpeggiated upper voice
    const notesToPlay = activeMode === "Bass"
      ? [chord[0]]
      : activeMode === "Vocals"
        ? [chord[4] + (beatInBar === 2 ? 2 : 0)]
        : [chord[0], chord[1 + (beatInBar % 3)], chord[4]];

    notesToPlay.forEach((midi, idx) => {
      if (activeMode === "Backing" && idx === 2 && beatInBar % 2 === 1) return;
      const osc = audioCtx.createOscillator();
      osc.type = idx === 0 ? "triangle" : "sine";
      const freq = 440 * Math.pow(2, (midi + totalSemitones - 69) / 12);
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.45 / state.tempo);
    });

    // Advance playhead respecting A-B loop
    state.playhead += 1;
    if (state.loopEnabled) {
      if (state.playhead > LOOP_END || state.playhead < LOOP_START) {
        state.playhead = LOOP_START;
      }
    } else if (state.playhead >= peaks.length) {
      state.playhead = 0;
    }
    chordStep += 1;
    renderState();

    const stepMs = Math.max(160, Math.round(380 / state.tempo));
    stepTimer = window.setTimeout(triggerStep, stepMs);
  };

  const stopAudition = () => {
    state.isPlaying = false;
    if (stepTimer) {
      clearTimeout(stepTimer);
      stepTimer = null;
    }
    auditionBtn.setAttribute("aria-pressed", "false");
    auditionLabel.textContent = "Audition Console";
  };

  auditionBtn.addEventListener("click", async () => {
    if (state.isPlaying) {
      stopAudition();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
    state.isPlaying = true;
    auditionBtn.setAttribute("aria-pressed", "true");
    auditionLabel.textContent = "Stop Audition";
    triggerStep();
  });

  editionBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.edition = btn.dataset.setEdition;
      renderState();
    });
  });

  pitchSlider.addEventListener("input", () => {
    state.semitones = Number(pitchSlider.value);
    renderState();
  });

  centsSlider.addEventListener("input", () => {
    state.cents = Number(centsSlider.value);
    renderState();
  });

  tempoSlider.addEventListener("input", () => {
    state.tempo = Number(tempoSlider.value) / 100;
    renderState();
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.semitones = Number(btn.dataset.presetSt);
      state.cents = 0;
      pitchSlider.value = String(state.semitones);
      centsSlider.value = "0";
      renderState();
    });
  });

  loopToggle.addEventListener("click", () => {
    state.loopEnabled = !state.loopEnabled;
    if (state.loopEnabled && (state.playhead < LOOP_START || state.playhead > LOOP_END)) {
      state.playhead = LOOP_START;
    }
    renderState();
  });

  cueBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetIdx = Number(btn.dataset.cueIndex);
      state.playhead = targetIdx;
      if (targetIdx < LOOP_START || targetIdx > LOOP_END) {
        state.loopEnabled = false;
      }
      renderState();
    });
  });

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.listeningMode = btn.dataset.listenMode;
      renderState();
    });
  });

  renderState();
}

initSiteNav();
initPracticeConsole();
