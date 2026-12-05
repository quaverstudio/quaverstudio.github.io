import { TRANSLATIONS, detectInitialLanguage, resolveLanguage } from "./i18n.js";

let activeLang = "en";
const langListeners = [];

function t(key) {
  return TRANSLATIONS[activeLang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
}

function applyLanguage(lang, { persist = true } = {}) {
  activeLang = resolveLanguage(lang);
  if (persist) {
    localStorage.setItem("quaver_site_lang", activeLang);
  }

  document.documentElement.lang = activeLang;
  document.documentElement.dir = activeLang === "ar" ? "rtl" : "ltr";

  const select = document.getElementById("lang-select");
  if (select && select.value !== activeLang) {
    select.value = activeLang;
  }

  if (document.getElementById("practice-console")) {
    document.title = t("meta.title");
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", t("meta.description"));
  }

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const val = t(el.dataset.i18n);
    if (val) el.textContent = val;
  });

  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const val = t(el.dataset.i18nHtml);
    if (val) el.innerHTML = val;
  });

  langListeners.forEach((fn) => fn(activeLang));
}

function initLanguageSwitcher() {
  const select = document.getElementById("lang-select");
  const initial = detectInitialLanguage();
  applyLanguage(initial, { persist: false });

  select?.addEventListener("change", () => {
    applyLanguage(select.value, { persist: true });
  });
}

// 1. Theme Mode (System / Light / Dark) persisted in localStorage
function initThemeToggle() {
  const root = document.documentElement;
  const btn = document.getElementById("theme-toggle");
  const label = document.getElementById("theme-label");
  const STORAGE_KEY = "quaver_site_theme";
  const order = ["system", "light", "dark"];

  let current = localStorage.getItem(STORAGE_KEY) || "system";
  if (!order.includes(current)) current = "system";

  const apply = () => {
    if (current === "system") {
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", current);
    }
    const labelText = t(`theme.${current}`);
    if (label) label.textContent = labelText;
    if (btn) btn.setAttribute("aria-label", `${labelText}`);
  };

  langListeners.push(apply);
  apply();
  btn?.addEventListener("click", () => {
    current = order[(order.indexOf(current) + 1) % order.length];
    localStorage.setItem(STORAGE_KEY, current);
    apply();
  });
}

// 2. Responsive Navigation Bar
function initSiteNav() {
  const header = document.querySelector(".site-header");
  const inner = header?.querySelector(".header-inner");
  const menu = document.getElementById("site-menu");
  if (!header || !inner || !menu) return;

  const syncLayout = () => {
    const isWide = window.innerWidth >= 960;
    if (isWide) {
      header.classList.add("is-wide");
      menu.removeAttribute("popover");
    } else {
      header.classList.remove("is-wide");
      menu.setAttribute("popover", "auto");
    }
  };

  window.addEventListener("resize", syncLayout);
  syncLayout();

  menu.addEventListener("click", (event) => {
    const link = event.target.closest("a[href^='#']");
    if (link && menu.hasAttribute("popover") && typeof menu.hidePopover === "function") {
      try { menu.hidePopover(); } catch {}
    }
  });
}

// 3. Interactive Quaver Pocket Practice Console (with Live Spectrum + Clip Mode)
function initPracticeConsole() {
  const consoleEl = document.getElementById("practice-console");
  if (!consoleEl) return;

  const waveformHost = document.getElementById("waveform-bars");
  const spectrumHost = document.getElementById("spectrum-backdrop");
  const pitchSlider = document.getElementById("pitch-slider");
  const centsSlider = document.getElementById("cents-slider");
  const tempoSlider = document.getElementById("tempo-slider");
  const pitchReadout = document.getElementById("lcd-pitch");
  const tempoReadout = document.getElementById("lcd-tempo");
  const memoryBadge = document.getElementById("memory-badge");
  const exportStem = document.getElementById("export-stem");
  const exportActionBtn = document.getElementById("export-action-btn");
  const exportBtnLabel = document.getElementById("export-btn-label");
  const auditionBtn = document.getElementById("audition-btn");
  const auditionLabel = document.getElementById("audition-label");
  const loopToggle = document.getElementById("loop-toggle");
  const clipModeSelect = document.getElementById("clip-mode-select");
  const loopWindow = document.getElementById("loop-window");
  const loopPinA = document.getElementById("loop-pin-a");
  const loopPinB = document.getElementById("loop-pin-b");
  const playheadLine = document.getElementById("playhead-line");
  const clipOverlay = document.getElementById("clip-overlay");
  const studioBlocks = consoleEl.querySelectorAll(".studio-only-block");
  const editionBtns = consoleEl.querySelectorAll("[data-set-edition]");
  const presetBtns = consoleEl.querySelectorAll("[data-preset-st]");
  const modeBtns = consoleEl.querySelectorAll("[data-listen-mode]");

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
    clipMode: false,
    listeningMode: "Backing",
    playhead: 12,
    isPlaying: false,
    justExported: false,
  };

  const barEls = peaks.map((peak) => {
    const bar = document.createElement("span");
    bar.className = "wave-bar";
    bar.style.setProperty("--peak", `${peak}%`);
    waveformHost.appendChild(bar);
    return bar;
  });

  const specCols = Array.from({ length: 18 }, () => {
    const col = document.createElement("span");
    col.className = "spectrum-col";
    col.style.setProperty("--spec", "10%");
    spectrumHost?.appendChild(col);
    return col;
  });

  const formatSigned = (num, unit) => `${num > 0 ? "+" : ""}${num} ${unit}`;

  const updateSpectrum = (active) => {
    spectrumHost?.classList.toggle("is-active", active);
    specCols.forEach((col, i) => {
      const h = active ? 18 + Math.round(Math.abs(Math.sin(Date.now() / 180 + i * 0.7)) * 78) : 10;
      col.style.setProperty("--spec", `${h}%`);
    });
  };

  const renderState = () => {
    consoleEl.dataset.edition = state.edition;
    const isStudio = state.edition === "studio";
    if (!isStudio) state.clipMode = false;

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
    memoryBadge.textContent = isStudio ? t("console.sessionSaved") : t("console.recentTracks");
    auditionLabel.textContent = state.isPlaying ? t("console.stopAudition") : t("console.audition");
    if (exportBtnLabel) {
      exportBtnLabel.textContent = state.justExported ? t("console.saved") : t("console.export");
    }

    const showLoop = state.loopEnabled && !state.clipMode;
    loopToggle.setAttribute("aria-pressed", String(showLoop));
    loopToggle.querySelector("span").textContent = showLoop ? t("console.loopOn") : t("console.loopOff");
    loopWindow.hidden = !showLoop;
    loopPinA.hidden = !showLoop;
    loopPinB.hidden = !showLoop;

    if (clipModeSelect) {
      clipModeSelect.value = state.clipMode ? "clip" : "classic";
    }
    if (clipOverlay) clipOverlay.hidden = !state.clipMode;
    if (playheadLine) {
      const pct = Math.min(97, Math.max(3, (state.playhead / (peaks.length - 1)) * 100));
      playheadLine.style.insetInlineStart = `${pct}%`;
    }

    presetBtns.forEach((btn) => {
      const targetSt = Number(btn.dataset.presetSt);
      btn.setAttribute("aria-pressed", String(state.semitones === targetSt && effectiveCents === 0));
    });

    modeBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.listenMode === state.listeningMode));
    });

    const scopeSlug = state.clipMode ? "edited_3clips" : (showLoop ? "clip_0105-0142" : "full");
    const stSlug = `${state.semitones >= 0 ? "+" : ""}${state.semitones}st`;
    const tempoSlug = `${Math.round(state.tempo * 100)}pct`;
    const modeSlug = state.listeningMode.toLowerCase();
    if (exportStem) {
      exportStem.textContent = `champ_de_tournesol_${stSlug}_${tempoSlug}_${modeSlug}_${scopeSlug}`;
    }

    barEls.forEach((bar, idx) => {
      const inLoop = showLoop && idx >= LOOP_START && idx <= LOOP_END;
      bar.classList.toggle("is-in-loop", inLoop && idx > state.playhead);
      bar.classList.toggle("is-played", idx <= state.playhead);
    });
  };

  let audioCtx = null;
  let stepTimer = null;
  let chordStep = 0;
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
    if (activeMode === "Vocals") {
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

    const notesToPlay = activeMode === "Vocals"
      ? [chord[4] + (beatInBar === 2 ? 2 : 0)]
      : [chord[0], chord[1 + (beatInBar % 3)], chord[4]];

    notesToPlay.forEach((midi, idx) => {
      if (activeMode === "Backing" && idx === 2 && beatInBar % 2 === 1) return;
      const osc = audioCtx.createOscillator();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(440 * Math.pow(2, (midi + totalSemitones - 69) / 12), now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.45 / state.tempo);
    });

    state.playhead += 1;
    const loopActive = state.loopEnabled && !state.clipMode;
    if (loopActive) {
      if (state.playhead > LOOP_END || state.playhead < LOOP_START) state.playhead = LOOP_START;
    } else if (state.playhead >= peaks.length) {
      state.playhead = 0;
    }
    chordStep += 1;
    updateSpectrum(true);
    renderState();

    stepTimer = window.setTimeout(triggerStep, Math.max(160, Math.round(380 / state.tempo)));
  };

  const stopAudition = () => {
    state.isPlaying = false;
    if (stepTimer) {
      clearTimeout(stepTimer);
      stepTimer = null;
    }
    updateSpectrum(false);
    auditionBtn.setAttribute("aria-pressed", "false");
    auditionLabel.textContent = t("console.audition");
  };

  auditionBtn.addEventListener("click", async () => {
    if (state.isPlaying) {
      stopAudition();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    state.isPlaying = true;
    auditionBtn.setAttribute("aria-pressed", "true");
    auditionLabel.textContent = t("console.stopAudition");
    triggerStep();
  });

  editionBtns.forEach((btn) => btn.addEventListener("click", () => {
    state.edition = btn.dataset.setEdition;
    renderState();
  }));
  pitchSlider.addEventListener("input", () => { state.semitones = Number(pitchSlider.value); renderState(); });
  centsSlider.addEventListener("input", () => { state.cents = Number(centsSlider.value); renderState(); });
  tempoSlider.addEventListener("input", () => { state.tempo = Number(tempoSlider.value) / 100; renderState(); });
  presetBtns.forEach((btn) => btn.addEventListener("click", () => {
    state.semitones = Number(btn.dataset.presetSt);
    state.cents = 0;
    pitchSlider.value = String(state.semitones);
    centsSlider.value = "0";
    renderState();
  }));
  loopToggle.addEventListener("click", () => {
    state.clipMode = false;
    state.loopEnabled = !state.loopEnabled;
    if (state.loopEnabled && (state.playhead < LOOP_START || state.playhead > LOOP_END)) state.playhead = LOOP_START;
    renderState();
  });
  clipModeSelect?.addEventListener("change", () => {
    state.clipMode = clipModeSelect.value === "clip";
    renderState();
  });
  modeBtns.forEach((btn) => btn.addEventListener("click", () => {
    state.listeningMode = btn.dataset.listenMode;
    renderState();
  }));

  let exportResetTimer = null;
  exportActionBtn?.addEventListener("click", () => {
    if (exportResetTimer) clearTimeout(exportResetTimer);
    state.justExported = true;
    exportActionBtn.classList.add("is-exported");
    renderState();
    exportResetTimer = window.setTimeout(() => {
      state.justExported = false;
      exportActionBtn.classList.remove("is-exported");
      renderState();
    }, 1600);
  });

  langListeners.push(renderState);
  renderState();
}

initLanguageSwitcher();
initThemeToggle();
initSiteNav();
initPracticeConsole();
