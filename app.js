import { TRANSLATIONS, detectInitialLanguage, resolveLanguage } from "./i18n.js";

let activeLang = "en";
const langListeners = [];
const themeListeners = [];

export function t(key) {
  return TRANSLATIONS[activeLang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
}

export function onLangChange(fn) {
  langListeners.push(fn);
}

export function onThemeChange(fn) {
  themeListeners.push(fn);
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

  if (document.querySelector('[data-page="studio"]')) {
    document.title = t("studioPage.metaTitle");
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", t("studioPage.metaDesc"));
  } else if (document.getElementById("practice-console")) {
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

  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const val = t(el.dataset.i18nAria);
    if (val) el.setAttribute("aria-label", val);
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
    themeListeners.forEach((fn) => fn());
  };

  langListeners.push(apply);
  apply();
  btn?.addEventListener("click", () => {
    current = order[(order.indexOf(current) + 1) % order.length];
    localStorage.setItem(STORAGE_KEY, current);
    apply();
  });

  window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener("change", () => {
    themeListeners.forEach((fn) => fn());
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

// 3. Interactive Quaver v2.5.0 Practice Console
function initPracticeConsole() {
  const consoleEl = document.getElementById("practice-console");
  if (!consoleEl) return;

  const canvas = document.getElementById("acoustic-canvas");
  const ctx = canvas?.getContext("2d");

  const trackTitleStem = document.getElementById("track-title-stem");
  const timeCurrentEl = document.getElementById("time-current");
  const timeDurationEl = document.getElementById("time-duration");
  const clipStatusInline = document.getElementById("clip-status-inline");
  const loopZoomBtn = document.getElementById("loop-zoom-btn");
  const clipOverlay = document.getElementById("clip-overlay");

  const loopPillGroup = document.getElementById("loop-pill-group");
  const btnLoopA = document.getElementById("btn-loop-a");
  const btnLoopB = document.getElementById("btn-loop-b");
  const loopATimeEl = document.getElementById("loop-a-time");
  const loopBTimeEl = document.getElementById("loop-b-time");
  const loopClearBtn = document.getElementById("loop-clear-btn");
  const loopToggle = document.getElementById("loop-toggle");
  const quickExtractBtn = document.getElementById("quick-extract-btn");
  const quickExtractLabel = document.getElementById("quick-extract-label");
  const quickExtractDur = document.getElementById("quick-extract-dur");

  const keyBpmPill = document.getElementById("key-bpm-pill");
  const countInToggle = document.getElementById("countin-toggle");
  const fineTuneToggle = document.getElementById("finetune-toggle");
  const fineTuneChevron = document.getElementById("finetune-chevron");
  const centsFaderRow = document.getElementById("cents-fader-row");

  const pitchReadoutBtn = document.getElementById("pitch-readout-btn");
  const centsReadoutBtn = document.getElementById("cents-readout-btn");
  const tempoReadoutBtn = document.getElementById("tempo-readout-btn");
  const pitchReadout = document.getElementById("lcd-pitch");
  const centsReadout = document.getElementById("lcd-cents");
  const tempoReadout = document.getElementById("lcd-tempo");

  const pitchTrack = document.getElementById("pitch-track");
  const centsTrack = document.getElementById("cents-track");
  const tempoTrack = document.getElementById("tempo-track");
  const pitchFill = document.getElementById("pitch-fill");
  const centsFill = document.getElementById("cents-fill");
  const tempoFill = document.getElementById("tempo-fill");
  const pitchNeedle = document.getElementById("pitch-needle");
  const centsNeedle = document.getElementById("cents-needle");
  const tempoNeedle = document.getElementById("tempo-needle");

  const memoryBadge = document.getElementById("memory-badge");
  const exportStem = document.getElementById("export-stem");
  const exportActionBtn = document.getElementById("export-action-btn");
  const exportBtnLabel = document.getElementById("export-btn-label");
  const auditionBtn = document.getElementById("audition-btn");
  const auditionLabel = document.getElementById("audition-label");
  const auditionIconUse = document.getElementById("audition-icon-use");
  const clipModeSelect = document.getElementById("clip-mode-select");

  const transportPod = document.getElementById("transport-pod");
  const transportPlay = document.getElementById("transport-play");
  const transportPlaySvg = document.getElementById("transport-play-svg");
  const transportPlayUse = document.getElementById("transport-play-use");
  const transportRewind = document.getElementById("transport-rewind");
  const transportForward = document.getElementById("transport-forward");
  const countInBadge = document.getElementById("countin-badge");

  const studioBlocks = consoleEl.querySelectorAll(".studio-only-block");
  const editionBtns = consoleEl.querySelectorAll("[data-set-edition]");
  const modeBtns = consoleEl.querySelectorAll("[data-listen-mode]");
  const guideBtns = consoleEl.querySelectorAll("[data-guide-level]");
  const guideVocalRow = document.getElementById("guide-vocal-row");
  const stemSegmentedTrack = modeBtns[0]?.closest(".segmented-track");
  const guideSegmentedTrack = document.getElementById("guide-track");

  const FULL_DURATION_SEC = 116; // 1:56
  const WAVE_BARS = 160;
  const SPECTRUM_BANDS = 48;
  const NOTE_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];

  // Generate realistic 160-bar musical phrase waveform envelope
  const fullWavePeaks = Array.from({ length: WAVE_BARS }, (_, i) => {
    const tNorm = i / (WAVE_BARS - 1);
    const introOutro = Math.sin(Math.pow(tNorm, 0.72) * Math.PI);
    const phrase = 0.62 + 0.38 * Math.sin(tNorm * Math.PI * 7.5 - 0.6);
    const transient = 0.78 + 0.22 * Math.abs(Math.sin(i * 1.73 + Math.cos(i * 0.41) * 1.6));
    const valley = (i > 34 && i < 42) || (i > 104 && i < 111) ? 0.46 : 1.0;
    return Math.max(0.12, Math.min(0.98, (0.16 + 0.84 * introOutro * phrase * transient) * valley));
  });

  const specHeights = new Float32Array(SPECTRUM_BANDS);
  const specPeaks = new Float32Array(SPECTRUM_BANDS);
  const specHoldTimers = new Float32Array(SPECTRUM_BANDS);
  const specVelocities = new Float32Array(SPECTRUM_BANDS);

  // Seed subtle initial Peak-Hold silhouette so console looks alive on first paint,
  // and animates dynamically at 60fps during WebAudio playback
  for (let i = 0; i < SPECTRUM_BANDS; i++) {
    const norm = i / (SPECTRUM_BANDS - 1);
    const env = (0.68 + 0.32 * Math.sin(norm * Math.PI)) * (1 - norm * 0.24);
    const h = Math.max(0.08, Math.min(0.85, env * (0.48 + 0.28 * Math.sin(i * 0.55))));
    specHeights[i] = h * 0.76;
    specPeaks[i] = h * 0.92;
  }

  const state = {
    edition: "studio",
    semitones: -2,
    cents: 0,
    fineTuneOpen: false,
    tempo: 0.85,
    loopEnabled: true,
    loopStart: 32 / FULL_DURATION_SEC, // 0:32
    loopEnd: 74 / FULL_DURATION_SEC,   // 1:14
    loopZoom: false,
    extractedClip: null, // { startFrac, endFrac } when Quick Clip Extract is active
    clipMode: false,
    countInEnabled: true,
    countInBeat: 0,
    listeningMode: "Backing",
    guideLevel: 20,
    playhead: 42 / FULL_DURATION_SEC,  // 0:42
    viewStart: 0,
    viewEnd: 1,
    isPlaying: false,
    justExported: false,
  };

  // Build vernier scale ticks inside all 3 integrated scale faders
  const populateTicks = (name, totalTicks, majorEvery) => {
    const host = consoleEl.querySelector(`[data-ticks-for="${name}"]`);
    if (!host) return;
    host.innerHTML = "";
    for (let i = 0; i < totalTicks; i++) {
      const tick = document.createElement("span");
      tick.className = i % majorEvery === 0 ? "vernier-tick is-major" : "vernier-tick";
      host.appendChild(tick);
    }
  };
  populateTicks("pitch", 25, 6);
  populateTicks("cents", 21, 5);
  populateTicks("tempo", 21, 5);

  const formatTime = (sec) => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem < 10 ? "0" : ""}${rem}`;
  };

  const getActiveDurationSec = () => {
    if (state.extractedClip) {
      return Math.max(4, (state.extractedClip.endFrac - state.extractedClip.startFrac) * FULL_DURATION_SEC);
    }
    return FULL_DURATION_SEC;
  };

  const updateFaderVisual = (trackEl, fillEl, needleEl, min, max, center, val) => {
    const pct = ((val - min) / (max - min)) * 100;
    const centerPct = ((center - min) / (max - min)) * 100;
    if (needleEl) {
      needleEl.style.insetInlineStart = `calc(0.7rem + (100% - 1.4rem) * ${(pct / 100).toFixed(4)})`;
    }
    if (fillEl) {
      const start = Math.min(pct, centerPct);
      const span = Math.abs(pct - centerPct);
      fillEl.style.insetInlineStart = `calc(0.7rem + (100% - 1.4rem) * ${(start / 100).toFixed(4)})`;
      fillEl.style.inlineSize = `calc((100% - 1.4rem) * ${(span / 100).toFixed(4)})`;
    }
    if (trackEl) {
      trackEl.setAttribute("aria-valuenow", String(val));
    }
  };

  const resolveCanvasPalette = () => {
    const cs = getComputedStyle(consoleEl);
    return {
      primary: cs.getPropertyValue("--primary").trim() || "#7a3e70",
      loopAccent: cs.getPropertyValue("--loop-accent").trim() || "#c58b00",
      loopContainer: cs.getPropertyValue("--loop-container").trim() || "#f5e1a7",
      onLoop: cs.getPropertyValue("--on-loop-container").trim() || "#2b1f00",
      mutedBar: cs.getPropertyValue("--border-strong").trim() || "#887880",
      borderSubtle: cs.getPropertyValue("--border-subtle").trim() || "#ccc",
      cut: cs.getPropertyValue("--clip-cut").trim() || "#b3261e",
      back: cs.getPropertyValue("--clip-back").trim() || "#006c4c",
      vocal: cs.getPropertyValue("--clip-vocal").trim() || "#7a5900",
    };
  };

  let palette = resolveCanvasPalette();
  themeListeners.push(() => {
    palette = resolveCanvasPalette();
    drawAcousticCanvas();
  });

  function drawRoundedRect(c, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.roundRect(x, y, w, h, rad);
    c.fill();
  }

  function drawAcousticCanvas() {
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, rect.width || 520);
    const cssH = Math.max(92, rect.height || 110);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const padX = 8;
    const topPinReserve = 15;
    const baselineY = topPinReserve + (cssH - topPinReserve - 4) * 0.65;
    const upperMaxH = baselineY - topPinReserve - 2;
    const lowerMaxH = cssH - baselineY - 3;
    const usableW = cssW - padX * 2;

    const vStart = state.viewStart;
    const vEnd = Math.max(vStart + 0.05, state.viewEnd);
    const vSpan = vEnd - vStart;
    const toX = (frac) => padX + ((frac - vStart) / vSpan) * usableW;

    const isStudio = state.edition === "studio";
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;

    // 1. Active A-B Loop Tinted Region (behind waveform bars)
    if (showLoop) {
      const lx0 = Math.max(padX, toX(state.loopStart));
      const lx1 = Math.min(cssW - padX, toX(state.loopEnd));
      if (lx1 > lx0 + 1) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = palette.loopAccent;
        drawRoundedRect(ctx, lx0, topPinReserve - 2, lx1 - lx0, baselineY - topPinReserve + 4, 4);
        ctx.restore();
      }
    }

    // 2. Clip Mode Segment Range Indicators
    if (isStudio && state.clipMode) {
      const segs = [
        { s: 0.0, e: 0.16, color: palette.cut },
        { s: 0.28, e: 0.62, color: palette.back },
        { s: 0.68, e: 0.92, color: palette.vocal },
      ];
      segs.forEach((seg) => {
        const sx0 = Math.max(padX, toX(seg.s));
        const sx1 = Math.min(cssW - padX, toX(seg.e));
        if (sx1 > sx0 + 2) {
          ctx.fillStyle = seg.color;
          drawRoundedRect(ctx, sx0, 4, sx1 - sx0, 3.2, 1.6);
        }
      });
    }

    // 3. Route C 48-Band Sub-Baseline Live Spectrum + Floating Peak-Hold Dots
    const specSlot = usableW / SPECTRUM_BANDS;
    const specBarW = Math.max(1.5, Math.min(2.6, specSlot * 0.46));
    const deckBottom = cssH - 2;
    const deckUsable = lowerMaxH * 0.94;
    for (let i = 0; i < SPECTRUM_BANDS; i++) {
      const bx = padX + i * specSlot + (specSlot - specBarW) * 0.5;
      const lvl = specHeights[i];
      const pk = specPeaks[i];
      if (lvl > 0.015) {
        const bh = Math.max(1.5, lvl * deckUsable);
        ctx.save();
        ctx.globalAlpha = state.isPlaying ? 0.30 : 0.18;
        ctx.fillStyle = palette.primary;
        drawRoundedRect(ctx, bx, deckBottom - bh, specBarW, bh, specBarW / 2);
        ctx.restore();
      }
      if (pk > 0.03) {
        const py = Math.max(baselineY + 1.5, deckBottom - 1.8 - pk * deckUsable);
        ctx.save();
        ctx.globalAlpha = state.isPlaying ? 0.66 : 0.38;
        ctx.fillStyle = palette.primary;
        drawRoundedRect(ctx, bx, py, specBarW, 1.8, 0.9);
        ctx.restore();
      }
    }

    // 4. 160-Bar High-Density Micro-Bar Waveform + Optical Mirror Reflection
    const barSlot = usableW / WAVE_BARS;
    const barW = Math.max(1.15, Math.min(2.4, barSlot * 0.64));
    const srcStart = state.extractedClip ? state.extractedClip.startFrac : 0;
    const srcSpan = state.extractedClip ? (state.extractedClip.endFrac - state.extractedClip.startFrac) : 1;

    for (let i = 0; i < WAVE_BARS; i++) {
      const localFrac = vStart + ((i + 0.5) / WAVE_BARS) * vSpan;
      const globalFrac = Math.max(0, Math.min(1, srcStart + localFrac * srcSpan));
      const exactIdx = globalFrac * (fullWavePeaks.length - 1);
      const i0 = Math.floor(exactIdx);
      const i1 = Math.min(fullWavePeaks.length - 1, i0 + 1);
      const f = exactIdx - i0;
      const amp = fullWavePeaks[i0] * (1 - f) + fullWavePeaks[i1] * f;

      const x = padX + i * barSlot + (barSlot - barW) * 0.5;
      const upperH = Math.max(2, amp * upperMaxH);
      const reflH = Math.max(1.2, amp * lowerMaxH * 0.54);

      const isPlayed = localFrac <= state.playhead;
      const inLoop = showLoop && localFrac >= state.loopStart && localFrac <= state.loopEnd;

      let barColor = palette.mutedBar;
      let upperAlpha = 0.36;
      if (isPlayed) {
        barColor = palette.primary;
        upperAlpha = 0.96;
      } else if (inLoop) {
        barColor = palette.loopAccent;
        upperAlpha = 0.86;
      }

      ctx.save();
      ctx.globalAlpha = upperAlpha;
      ctx.fillStyle = barColor;
      drawRoundedRect(ctx, x, baselineY - upperH, barW, upperH, barW / 2);

      // Optical mirror reflection with vertical extinction
      const grad = ctx.createLinearGradient(0, baselineY + 1, 0, baselineY + 1 + reflH);
      grad.addColorStop(0, barColor);
      grad.addColorStop(1, "transparent");
      ctx.globalAlpha = isPlayed ? 0.24 : (inLoop ? 0.20 : 0.11);
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, x, baselineY + 1.2, barW, reflH, barW / 2);
      ctx.restore();
    }

    // Subtle acoustic baseline hairline
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = palette.borderSubtle;
    ctx.fillRect(padX, baselineY, usableW, 0.9);
    ctx.restore();

    // 5. Direct A & B Loop Stems + Flag Badges
    if (showLoop) {
      const drawFlag = (frac, label) => {
        if (frac < vStart - 0.02 || frac > vEnd + 0.02) return;
        const fx = Math.max(padX + 7, Math.min(cssW - padX - 7, toX(frac)));
        ctx.save();
        ctx.fillStyle = palette.loopAccent;
        ctx.fillRect(fx - 0.9, topPinReserve - 1, 1.8, baselineY - topPinReserve + 2);
        drawRoundedRect(ctx, fx - 7.5, 1, 15, 13, 3.5);
        ctx.fillStyle = "#ffffff";
        if (document.documentElement.dataset.theme === "dark" ||
            (!document.documentElement.dataset.theme && window.matchMedia?.("(prefers-color-scheme: dark)").matches)) {
          ctx.fillStyle = "#261c00";
        }
        ctx.font = "800 9px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, fx, 7.8);
        ctx.restore();
      };
      drawFlag(state.loopStart, "A");
      drawFlag(state.loopEnd, "B");
    }

    // 6. 120fps Playhead Needle + Crest Dot
    if (state.playhead >= vStart - 0.01 && state.playhead <= vEnd + 0.01) {
      const px = Math.max(padX, Math.min(cssW - padX, toX(state.playhead)));
      ctx.save();
      ctx.fillStyle = palette.primary;
      drawRoundedRect(ctx, px - 1.15, topPinReserve + 2, 2.3, baselineY - topPinReserve + 2, 1.15);
      ctx.beginPath();
      ctx.arc(px, topPinReserve + 2, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  const renderState = () => {
    consoleEl.dataset.edition = state.edition;
    palette = resolveCanvasPalette();
    const isStudio = state.edition === "studio";
    if (!isStudio) {
      state.clipMode = false;
      state.fineTuneOpen = false;
      state.extractedClip = null;
    }

    editionBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.setEdition === state.edition));
    });

    studioBlocks.forEach((el) => {
      if (el === centsFaderRow) {
        el.hidden = !(isStudio && state.fineTuneOpen);
      } else if (el === quickExtractBtn) {
        const canShowExtract = isStudio && !state.clipMode && (state.loopEnabled || state.extractedClip !== null);
        el.hidden = !canShowExtract;
      } else {
        el.hidden = !isStudio;
      }
    });

    if (fineTuneToggle) {
      fineTuneToggle.setAttribute("aria-expanded", String(isStudio && state.fineTuneOpen));
    }
    if (fineTuneChevron) {
      fineTuneChevron.textContent = state.fineTuneOpen ? "▴" : "▾";
    }

    const effectiveCents = isStudio ? state.cents : 0;
    const pitchModified = state.semitones !== 0 || (!state.fineTuneOpen && effectiveCents !== 0);
    const stText = state.semitones === 0 && (!isStudio || effectiveCents === 0)
      ? t("console.original")
      : `${state.semitones > 0 ? "+" : ""}${state.semitones} ST${!state.fineTuneOpen && effectiveCents !== 0 ? ` ${effectiveCents > 0 ? "+" : ""}${effectiveCents}\u00A2` : ""}`;
    pitchReadout.textContent = stText;
    pitchReadoutBtn?.setAttribute("data-modified", String(pitchModified));

    if (centsReadout) {
      centsReadout.textContent = `${effectiveCents > 0 ? "+" : ""}${effectiveCents} \u00A2`;
      centsReadoutBtn?.setAttribute("data-modified", String(effectiveCents !== 0));
    }

    tempoReadout.textContent = `${state.tempo.toFixed(2)}x`;
    tempoReadoutBtn?.setAttribute("data-modified", String(Math.abs(state.tempo - 1.0) > 0.004));

    updateFaderVisual(pitchTrack, pitchFill, pitchNeedle, -12, 12, 0, state.semitones);
    updateFaderVisual(centsTrack, centsFill, centsNeedle, -50, 50, 0, effectiveCents);
    updateFaderVisual(tempoTrack, tempoFill, tempoNeedle, 50, 150, 100, Math.round(state.tempo * 100));

    consoleEl.querySelectorAll("[data-anchor-target='pitch']").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.anchorVal) === state.semitones);
    });
    consoleEl.querySelectorAll("[data-anchor-target='cents']").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.anchorVal) === effectiveCents);
    });
    consoleEl.querySelectorAll("[data-anchor-target='tempo']").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.anchorVal) === Math.round(state.tempo * 100));
    });

    // Studio Key & BPM Live Readout
    if (keyBpmPill) {
      const targetKey = NOTE_NAMES[((state.semitones % 12) + 12) % 12];
      const targetBpm = Math.round(120 * state.tempo);
      const keyPart = state.semitones === 0 ? "Key C" : `C \u2192 ${targetKey}`;
      const bpmPart = Math.abs(state.tempo - 1) < 0.005 ? "120 BPM" : `120 \u2192 ${targetBpm} BPM`;
      keyBpmPill.textContent = `${keyPart} \u00B7 ${bpmPart}`;
    }
    countInToggle?.setAttribute("aria-pressed", String(state.countInEnabled));

    // Track title & duration (supports 1-tap Quick Clip Extract)
    const activeDur = getActiveDurationSec();
    if (trackTitleStem) {
      trackTitleStem.textContent = state.extractedClip ? "Champ_de_Tournesol_clip" : "Champ_de_Tournesol";
    }
    if (timeCurrentEl) timeCurrentEl.textContent = formatTime(state.playhead * activeDur);
    if (timeDurationEl) timeDurationEl.textContent = formatTime(activeDur);

    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    loopPillGroup?.setAttribute("data-loop-active", String(showLoop));
    loopToggle?.setAttribute("aria-pressed", String(showLoop));
    if (loopATimeEl) loopATimeEl.textContent = formatTime(state.loopStart * FULL_DURATION_SEC);
    if (loopBTimeEl) loopBTimeEl.textContent = formatTime(state.loopEnd * FULL_DURATION_SEC);
    if (loopClearBtn) loopClearBtn.hidden = !showLoop;

    if (loopZoomBtn) {
      loopZoomBtn.hidden = !showLoop;
      loopZoomBtn.setAttribute("aria-pressed", String(showLoop && state.loopZoom));
    }

    if (quickExtractBtn && !quickExtractBtn.hidden) {
      if (state.extractedClip) {
        quickExtractLabel.textContent = `\u2190 ${t("console.backFullTrack")}`;
        quickExtractDur.textContent = formatTime(FULL_DURATION_SEC);
      } else {
        quickExtractLabel.textContent = t("console.extractClip");
        const clipLen = Math.max(1, (state.loopEnd - state.loopStart) * FULL_DURATION_SEC);
        quickExtractDur.textContent = formatTime(clipLen);
      }
    }

    if (clipModeSelect) clipModeSelect.value = state.clipMode ? "clip" : "classic";
    if (clipOverlay) clipOverlay.hidden = !state.clipMode;
    if (clipStatusInline) {
      clipStatusInline.hidden = !state.clipMode;
      clipStatusInline.textContent = `${state.semitones > 0 ? "+" : ""}${state.semitones} ST \u00B7 ${state.tempo.toFixed(2)}x`;
    }

    // Sliding Segmented AI Stem Track + Guide Vocal
    const modes = ["Original", "Backing", "Vocals"];
    const modeIdx = Math.max(0, modes.indexOf(state.listeningMode));
    stemSegmentedTrack?.style.setProperty("--seg-index", String(modeIdx));
    modeBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.listenMode === state.listeningMode));
    });

    if (guideVocalRow) {
      guideVocalRow.hidden = !(isStudio && state.listeningMode === "Backing");
    }
    const guides = [0, 20, 40];
    const guideIdx = Math.max(0, guides.indexOf(state.guideLevel));
    guideSegmentedTrack?.style.setProperty("--seg-index", String(guideIdx));
    guideBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(Number(btn.dataset.guideLevel) === state.guideLevel));
    });

    memoryBadge.textContent = isStudio ? t("console.sessionSaved") : t("console.recentTracks");

    const activeTransport = state.isPlaying || state.countInBeat > 0;
    auditionBtn?.setAttribute("aria-pressed", String(activeTransport));
    auditionLabel.textContent = activeTransport ? t("console.stopAudition") : t("console.audition");
    auditionIconUse?.setAttribute("href", activeTransport ? "#ico-pause" : "#ico-play");

    transportPod?.setAttribute("data-playing", String(activeTransport));
    transportPod?.setAttribute("data-countin", String(state.countInBeat));
    transportPlay?.setAttribute("aria-pressed", String(activeTransport));
    if (state.countInBeat > 0) {
      if (countInBadge) {
        countInBadge.hidden = false;
        countInBadge.textContent = String(state.countInBeat);
      }
      if (transportPlaySvg) transportPlaySvg.style.display = "none";
    } else {
      if (countInBadge) countInBadge.hidden = true;
      if (transportPlaySvg) transportPlaySvg.style.display = "";
      transportPlayUse?.setAttribute("href", activeTransport ? "#ico-pause" : "#ico-play");
    }

    if (exportBtnLabel) {
      exportBtnLabel.textContent = state.justExported ? t("console.saved") : t("console.export");
    }
    const scopeSlug = state.clipMode
      ? "edited_3clips"
      : (state.extractedClip || showLoop ? "clip" : "full");
    const stSlug = `${state.semitones >= 0 ? "+" : ""}${state.semitones}st`;
    const tempoSlug = `${Math.round(state.tempo * 100)}pct`;
    const modeSlug = state.listeningMode.toLowerCase();
    if (exportStem) {
      exportStem.textContent = `champ_de_tournesol_${stSlug}_${tempoSlug}_${modeSlug}_${scopeSlug}`;
    }

    drawAcousticCanvas();
  };

  // Interactive Vernier Scale Fader Dragging & Keyboard Accessibility
  function bindVernierFader(trackEl, min, max, step, snapCenter, snapRadius, onValue) {
    if (!trackEl) return;
    const pointerToVal = (clientX) => {
      const r = trackEl.getBoundingClientRect();
      const pad = 11;
      const w = Math.max(24, r.width - pad * 2);
      const norm = Math.max(0, Math.min(1, (clientX - (r.left + pad)) / w));
      const raw = min + norm * (max - min);
      const stepped = Math.round(raw / step) * step;
      if (Math.abs(stepped - snapCenter) <= snapRadius && Math.abs(raw - snapCenter) <= snapRadius * 0.85) {
        return snapCenter;
      }
      return Math.max(min, Math.min(max, stepped));
    };

    let dragging = false;
    trackEl.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".vernier-anchor")) return;
      dragging = true;
      trackEl.setPointerCapture?.(e.pointerId);
      onValue(pointerToVal(e.clientX));
    });
    trackEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      onValue(pointerToVal(e.clientX));
    });
    const endDrag = () => { dragging = false; };
    trackEl.addEventListener("pointerup", endDrag);
    trackEl.addEventListener("pointercancel", endDrag);

    trackEl.addEventListener("keydown", (e) => {
      const cur = Number(trackEl.getAttribute("aria-valuenow") || snapCenter);
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
        e.preventDefault();
        onValue(Math.max(min, cur - step));
      } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
        e.preventDefault();
        onValue(Math.min(max, cur + step));
      } else if (e.key === "Home") {
        e.preventDefault();
        onValue(snapCenter);
      }
    });
  }

  bindVernierFader(pitchTrack, -12, 12, 1, 0, 0.55, (v) => { state.semitones = v; renderState(); });
  bindVernierFader(centsTrack, -50, 50, 5, 0, 2.8, (v) => { state.cents = v; renderState(); });
  bindVernierFader(tempoTrack, 50, 150, 5, 100, 2.8, (v) => { state.tempo = v / 100; renderState(); });

  consoleEl.querySelectorAll("[data-anchor-target]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const target = btn.dataset.anchorTarget;
      const val = Number(btn.dataset.anchorVal);
      if (target === "pitch") state.semitones = val;
      else if (target === "cents") state.cents = val;
      else if (target === "tempo") state.tempo = val / 100;
      renderState();
    });
  });

  consoleEl.querySelectorAll("[data-step-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.stepTarget;
      const delta = Number(btn.dataset.stepDelta);
      if (target === "pitch") state.semitones = Math.max(-12, Math.min(12, state.semitones + delta));
      else if (target === "cents") state.cents = Math.max(-50, Math.min(50, state.cents + delta));
      else if (target === "tempo") state.tempo = Math.max(0.5, Math.min(1.5, Math.round(state.tempo * 100 + delta) / 100));
      renderState();
    });
  });

  pitchReadoutBtn?.addEventListener("click", () => {
    state.semitones = 0;
    if (!state.fineTuneOpen) state.cents = 0;
    renderState();
  });
  centsReadoutBtn?.addEventListener("click", () => {
    state.cents = 0;
    renderState();
  });
  tempoReadoutBtn?.addEventListener("click", () => {
    state.tempo = 1.0;
    renderState();
  });
  fineTuneToggle?.addEventListener("click", () => {
    state.fineTuneOpen = !state.fineTuneOpen;
    renderState();
  });
  countInToggle?.addEventListener("click", () => {
    state.countInEnabled = !state.countInEnabled;
    renderState();
  });

  // Direct Canvas Scrubbing & Draggable A/B Flags
  if (canvas) {
    let dragKind = null; // "playhead" | "a" | "b"
    const xToFrac = (clientX) => {
      const r = canvas.getBoundingClientRect();
      const padX = 8;
      const norm = Math.max(0, Math.min(1, (clientX - (r.left + padX)) / Math.max(24, r.width - padX * 2)));
      return Math.max(0, Math.min(1, state.viewStart + norm * (state.viewEnd - state.viewStart)));
    };
    const fracToClientX = (frac) => {
      const r = canvas.getBoundingClientRect();
      const padX = 8;
      const norm = (frac - state.viewStart) / Math.max(0.05, state.viewEnd - state.viewStart);
      return r.left + padX + norm * (r.width - padX * 2);
    };

    canvas.addEventListener("pointerdown", (e) => {
      const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
      if (showLoop) {
        const ax = fracToClientX(state.loopStart);
        const bx = fracToClientX(state.loopEnd);
        if (Math.abs(e.clientX - ax) <= 14) dragKind = "a";
        else if (Math.abs(e.clientX - bx) <= 14) dragKind = "b";
        else dragKind = "playhead";
      } else {
        dragKind = "playhead";
      }
      canvas.setPointerCapture?.(e.pointerId);
      const f = xToFrac(e.clientX);
      if (dragKind === "a") state.loopStart = Math.min(state.loopEnd - 0.06, f);
      else if (dragKind === "b") state.loopEnd = Math.max(state.loopStart + 0.06, f);
      else state.playhead = f;
      renderState();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!dragKind) return;
      const f = xToFrac(e.clientX);
      if (dragKind === "a") state.loopStart = Math.min(state.loopEnd - 0.06, f);
      else if (dragKind === "b") state.loopEnd = Math.max(state.loopStart + 0.06, f);
      else state.playhead = f;
      renderState();
    });

    const releaseCanvas = () => { dragKind = null; };
    canvas.addEventListener("pointerup", releaseCanvas);
    canvas.addEventListener("pointercancel", releaseCanvas);
    window.addEventListener("resize", drawAcousticCanvas);
  }

  // Loop Toolbar & 1-Tap Quick Clip Extract
  btnLoopA?.addEventListener("click", () => {
    if (state.extractedClip) return;
    state.clipMode = false;
    state.loopEnabled = true;
    if (state.playhead < state.loopEnd - 0.05) {
      state.loopStart = state.playhead;
    } else {
      state.playhead = state.loopStart;
    }
    renderState();
  });

  btnLoopB?.addEventListener("click", () => {
    if (state.extractedClip) return;
    state.clipMode = false;
    state.loopEnabled = true;
    if (state.playhead > state.loopStart + 0.05) {
      state.loopEnd = state.playhead;
    } else {
      state.playhead = state.loopStart;
    }
    renderState();
  });

  loopClearBtn?.addEventListener("click", () => {
    state.loopEnabled = false;
    state.loopZoom = false;
    syncZoomViewport(true);
    renderState();
  });

  loopToggle?.addEventListener("click", () => {
    if (state.extractedClip) {
      state.extractedClip = null;
    }
    state.clipMode = false;
    state.loopEnabled = !state.loopEnabled;
    if (!state.loopEnabled) state.loopZoom = false;
    if (state.loopEnabled && (state.playhead < state.loopStart || state.playhead > state.loopEnd)) {
      state.playhead = state.loopStart;
    }
    syncZoomViewport(false);
    renderState();
  });

  loopZoomBtn?.addEventListener("click", () => {
    state.loopZoom = !state.loopZoom;
    syncZoomViewport(false);
    renderState();
  });

  quickExtractBtn?.addEventListener("click", () => {
    if (state.extractedClip) {
      const prev = state.extractedClip;
      state.extractedClip = null;
      state.loopEnabled = true;
      state.playhead = prev.startFrac + state.playhead * (prev.endFrac - prev.startFrac);
    } else {
      state.extractedClip = { startFrac: state.loopStart, endFrac: state.loopEnd };
      state.loopZoom = false;
      state.playhead = 0;
    }
    syncZoomViewport(true);
    renderState();
  });

  function getTargetViewport() {
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    if (showLoop && state.loopZoom) {
      const mid = (state.loopStart + state.loopEnd) * 0.5;
      const span = Math.max(0.32, Math.min(0.65, (state.loopEnd - state.loopStart) * 1.45));
      const s = Math.max(0, Math.min(1 - span, mid - span * 0.5));
      return [s, s + span];
    }
    return [0, 1];
  }

  let zoomRaf = 0;
  function syncZoomViewport(immediate) {
    const [targetS, targetE] = getTargetViewport();
    if (immediate) {
      state.viewStart = targetS;
      state.viewEnd = targetE;
      return;
    }
    if (zoomRaf) cancelAnimationFrame(zoomRaf);
    const stepZoom = () => {
      state.viewStart += (targetS - state.viewStart) * 0.24;
      state.viewEnd += (targetE - state.viewEnd) * 0.24;
      if (Math.abs(targetS - state.viewStart) < 0.002 && Math.abs(targetE - state.viewEnd) < 0.002) {
        state.viewStart = targetS;
        state.viewEnd = targetE;
        drawAcousticCanvas();
        zoomRaf = 0;
        return;
      }
      drawAcousticCanvas();
      zoomRaf = requestAnimationFrame(stepZoom);
    };
    zoomRaf = requestAnimationFrame(stepZoom);
  }

  // WebAudio Synth + 4-Beat Count-In + 60fps Playhead & Spectrum Physics Loop
  let audioCtx = null;
  let stepTimer = null;
  let countInTimer = null;
  let animRaf = 0;
  let lastFrameMs = 0;
  let chordStep = 0;
  let beatPulse = 0;

  const progression = [
    [48, 60, 64, 67, 71],
    [45, 57, 60, 64, 67],
    [41, 53, 57, 60, 64],
    [43, 55, 59, 62, 64],
  ];

  const playCountInClick = (accent) => {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1180 : 860, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.14 : 0.09, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  };

  const triggerStep = () => {
    if (!audioCtx || !state.isPlaying) return;
    const now = audioCtx.currentTime;
    const isStudio = state.edition === "studio";
    const effectiveCents = isStudio ? state.cents : 0;
    const totalSemitones = state.semitones + effectiveCents / 100;
    const activeMode = isStudio ? state.listeningMode : "Original";
    const chord = progression[Math.floor(chordStep / 4) % progression.length];
    const beatInBar = chordStep % 4;

    const filter = audioCtx.createBiquadFilter();
    if (activeMode === "Vocals") {
      filter.type = "bandpass";
      filter.frequency.value = 1150;
      filter.Q.value = 1.15;
    } else if (activeMode === "Backing") {
      filter.type = "lowshelf";
      filter.frequency.value = 260;
      filter.gain.value = 3.5;
    } else {
      filter.type = "lowpass";
      filter.frequency.value = 3400;
    }

    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.42 / state.tempo);
    filter.connect(master);
    master.connect(audioCtx.destination);

    const notesToPlay = activeMode === "Vocals"
      ? [{ midi: chord[4] + (beatInBar === 2 ? 2 : 0), gain: 1.0, wave: "sine" }]
      : [
          { midi: chord[0], gain: 1.0, wave: "triangle" },
          { midi: chord[1 + (beatInBar % 3)], gain: 0.85, wave: "sine" },
          {
            midi: chord[4] + (beatInBar === 2 ? 2 : 0),
            gain: activeMode === "Backing" ? (state.guideLevel / 100) * 1.35 : 0.9,
            wave: "sine",
          },
        ];

    notesToPlay.forEach((n) => {
      if (n.gain <= 0.01) return;
      const osc = audioCtx.createOscillator();
      const voiceGain = audioCtx.createGain();
      osc.type = n.wave;
      osc.frequency.setValueAtTime(440 * Math.pow(2, (n.midi + totalSemitones - 69) / 12), now);
      voiceGain.gain.setValueAtTime(n.gain, now);
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start(now);
      osc.stop(now + 0.45 / state.tempo);
    });

    beatPulse = 1.0;
    chordStep += 1;
    stepTimer = window.setTimeout(triggerStep, Math.max(150, Math.round(380 / state.tempo)));
  };

  const tickAnimation = (nowMs) => {
    if (!state.isPlaying) {
      animRaf = 0;
      return;
    }
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    const activeDur = getActiveDurationSec();
    state.playhead += (dt * state.tempo * 2.4) / activeDur;
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    if (showLoop) {
      if (state.playhead > state.loopEnd || state.playhead < state.loopStart) {
        state.playhead = state.loopStart;
      }
    } else if (state.playhead >= 1) {
      state.playhead = 0;
    }

    if (timeCurrentEl) {
      timeCurrentEl.textContent = formatTime(state.playhead * activeDur);
    }

    beatPulse = Math.max(0, beatPulse - dt * 2.6);
    const phase = (nowMs / 1000) * state.tempo;
    const attack = 1 - Math.exp(-dt * 30);
    const decay = 1 - Math.exp(-dt * 8.5);
    const activeMode = state.edition === "studio" ? state.listeningMode : "Original";

    for (let i = 0; i < SPECTRUM_BANDS; i++) {
      const norm = i / (SPECTRUM_BANDS - 1);
      let bandWeight = (0.72 + 0.28 * Math.sin(norm * Math.PI)) * (1 - norm * 0.22);
      if (activeMode === "Vocals") {
        bandWeight *= 0.28 + 0.95 * Math.exp(-Math.pow((norm - 0.52) / 0.24, 2));
      } else if (activeMode === "Backing" && state.guideLevel === 0) {
        bandWeight *= 1 - 0.35 * Math.exp(-Math.pow((norm - 0.52) / 0.18, 2));
      }
      const w1 = 0.5 + 0.5 * Math.sin(phase * (3.1 + norm * 4.2) + i * 0.44);
      const w2 = 0.5 + 0.5 * Math.cos(phase * (5.3 + norm * 5.0) - i * 0.31);
      const target = Math.min(0.96, bandWeight * (0.34 + 0.38 * w1 + 0.22 * w2 + beatPulse * 0.26));

      const cur = specHeights[i];
      const next = target > cur ? cur + (target - cur) * attack : cur + (target - cur) * decay;
      specHeights[i] = next;

      if (next >= specPeaks[i]) {
        specPeaks[i] = next;
        specHoldTimers[i] = 0.062;
        specVelocities[i] = 0;
      } else if (specHoldTimers[i] > 0) {
        specHoldTimers[i] = Math.max(0, specHoldTimers[i] - dt);
      } else {
        specVelocities[i] += dt * 0.95;
        specPeaks[i] = Math.max(0, specPeaks[i] - specVelocities[i] * dt);
      }
    }

    drawAcousticCanvas();
    animRaf = requestAnimationFrame(tickAnimation);
  };

  const stopAudition = () => {
    state.isPlaying = false;
    state.countInBeat = 0;
    if (stepTimer) { clearTimeout(stepTimer); stepTimer = null; }
    if (countInTimer) { clearTimeout(countInTimer); countInTimer = null; }
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    lastFrameMs = 0;
    renderState();
  };

  const toggleAudition = async () => {
    if (state.isPlaying || state.countInBeat > 0) {
      stopAudition();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        try { await audioCtx.resume(); } catch {}
      }
    }

    const useCountIn = state.edition === "studio" && state.countInEnabled;
    const launchPlayback = () => {
      state.countInBeat = 0;
      state.isPlaying = true;
      lastFrameMs = 0;
      renderState();
      triggerStep();
      animRaf = requestAnimationFrame(tickAnimation);
    };

    if (useCountIn) {
      let beat = 1;
      const beatMs = Math.max(210, Math.round(430 / state.tempo));
      const runBeat = () => {
        if (beat > 4) {
          launchPlayback();
          return;
        }
        state.countInBeat = beat;
        playCountInClick(beat === 1);
        renderState();
        beat += 1;
        countInTimer = window.setTimeout(runBeat, beatMs);
      };
      runBeat();
    } else {
      launchPlayback();
    }
  };

  auditionBtn?.addEventListener("click", toggleAudition);
  transportPlay?.addEventListener("click", toggleAudition);

  transportRewind?.addEventListener("click", () => {
    const activeDur = getActiveDurationSec();
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    const next = state.playhead - 5 / activeDur;
    state.playhead = showLoop ? Math.max(state.loopStart, next) : Math.max(0, next);
    renderState();
  });

  transportForward?.addEventListener("click", () => {
    const activeDur = getActiveDurationSec();
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    const next = state.playhead + 5 / activeDur;
    state.playhead = showLoop ? Math.min(state.loopEnd, next) : Math.min(1, next);
    renderState();
  });

  editionBtns.forEach((btn) => btn.addEventListener("click", () => {
    state.edition = btn.dataset.setEdition;
    syncZoomViewport(true);
    renderState();
  }));

  clipModeSelect?.addEventListener("change", () => {
    state.clipMode = clipModeSelect.value === "clip";
    if (state.clipMode) {
      state.extractedClip = null;
      state.loopZoom = false;
    }
    syncZoomViewport(true);
    renderState();
  });

  modeBtns.forEach((btn) => btn.addEventListener("click", () => {
    state.listeningMode = btn.dataset.listenMode;
    renderState();
  }));

  guideBtns.forEach((btn) => btn.addEventListener("click", () => {
    state.guideLevel = Number(btn.dataset.guideLevel);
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

// 4. Auto-Expiring Holiday / Launch Sale Banner
// Match startDate/endDate (UTC) to your Google Play Console sale schedule, or set enabled: false.
// Append ?promo=preview to inspect outside the active window, or ?promo=expired to test auto-hide.
const PROMO_CAMPAIGN = {
  id: "holiday-2026-70off",
  enabled: true,
  timeZone: "UTC",
  startDate: "2026-12-26",
  startTime: "00:00:00",
  endDate: "2027-01-02",
  endTime: "23:59:59",
};

function formatDurationLocalized(duration, locale) {
  if (typeof duration?.toLocaleString === "function") {
    try {
      const text = duration.toLocaleString(locale, { style: "short" });
      if (text && !/^P/.test(text)) return text;
    } catch {}
  }
  if (typeof Intl !== "undefined" && typeof Intl.DurationFormat === "function") {
    try {
      const fmt = new Intl.DurationFormat(locale, { style: "short" });
      return fmt.format({
        days: duration.days || 0,
        hours: duration.hours || 0,
        minutes: duration.minutes || 0,
      });
    } catch {}
  }
  const parts = [];
  if (duration.days) parts.push(`${duration.days}d`);
  if (duration.hours) parts.push(`${duration.hours}h`);
  if (!parts.length && duration.minutes) parts.push(`${duration.minutes}m`);
  return parts.join(" ");
}

function initPromoBanner() {
  const banner = document.getElementById("promo-banner");
  if (!banner || !PROMO_CAMPAIGN.enabled) return;

  const countdownEl = document.getElementById("promo-countdown");
  const dismissBtn = document.getElementById("promo-dismiss");
  const dismissKey = `quaver_promo_dismissed_${PROMO_CAMPAIGN.id}`;

  const promoParam = new URLSearchParams(window.location.search).get("promo");
  const isPreview = promoParam === "preview";
  if (promoParam === "expired") {
    banner.hidden = true;
    return;
  }
  if (!isPreview) {
    try {
      if (sessionStorage.getItem(dismissKey) === "1") return;
    } catch {}
  }

  let tickTimer = null;
  let dismissed = false;

  const hideBanner = () => {
    banner.hidden = true;
    if (tickTimer) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
  };

  dismissBtn?.addEventListener("click", () => {
    dismissed = true;
    hideBanner();
    if (!isPreview) {
      try { sessionStorage.setItem(dismissKey, "1"); } catch {}
    }
  });

  // Zero-CDN synchronous evaluation: uses native Temporal when available, otherwise built-in UTC + Intl.DurationFormat
  const TemporalApi = typeof globalThis.Temporal !== "undefined" ? globalThis.Temporal : null;
  const tz = PROMO_CAMPAIGN.timeZone;
  const startZdt = TemporalApi
    ? TemporalApi.PlainDate.from(PROMO_CAMPAIGN.startDate)
        .toPlainDateTime(PROMO_CAMPAIGN.startTime)
        .toZonedDateTime(tz)
    : null;
  const endZdt = TemporalApi
    ? TemporalApi.PlainDate.from(PROMO_CAMPAIGN.endDate)
        .toPlainDateTime(PROMO_CAMPAIGN.endTime)
        .toZonedDateTime(tz)
    : null;

  const fallbackStartMs = Date.parse(`${PROMO_CAMPAIGN.startDate}T${PROMO_CAMPAIGN.startTime}Z`);
  const fallbackEndMs = Date.parse(`${PROMO_CAMPAIGN.endDate}T${PROMO_CAMPAIGN.endTime}Z`);

  const syncBanner = () => {
    if (dismissed) return;

    let active = false;
    let durationObj = null;

    if (TemporalApi && startZdt && endZdt) {
      const now = TemporalApi.Now.zonedDateTimeISO(tz);
      const sinceStart = now.since(startZdt);
      const untilEnd = now.until(endZdt, { largestUnit: "day", smallestUnit: "hour" });

      active = isPreview || (sinceStart.sign >= 0 && untilEnd.sign > 0);
      if (active) {
        if (untilEnd.sign > 0) {
          durationObj = (untilEnd.days === 0 && untilEnd.hours === 0)
            ? now.until(endZdt, { largestUnit: "hour", smallestUnit: "minute" })
            : untilEnd;
        } else if (isPreview) {
          durationObj = startZdt.until(endZdt, { largestUnit: "day", smallestUnit: "hour" });
        }
      }
    } else {
      const nowMs = Date.now();
      active = isPreview || (nowMs >= fallbackStartMs && nowMs < fallbackEndMs);
      if (active) {
        const remMs = nowMs < fallbackEndMs ? (fallbackEndMs - nowMs) : (fallbackEndMs - fallbackStartMs);
        const totalMin = Math.max(1, Math.floor(remMs / 60000));
        const days = Math.floor(totalMin / 1440);
        const hours = Math.floor((totalMin % 1440) / 60);
        const minutes = days === 0 && hours === 0 ? (totalMin % 60) : 0;
        durationObj = { days, hours, minutes };
      }
    }

    if (!active) {
      hideBanner();
      return;
    }

    if (countdownEl && durationObj) {
      const formatted = formatDurationLocalized(durationObj, activeLang);
      if (formatted) {
        countdownEl.textContent = t("promo.endsIn").replace("{time}", formatted);
        countdownEl.hidden = false;
      } else {
        countdownEl.hidden = true;
      }
    }
    banner.hidden = false;
  };

  langListeners.push(syncBanner);
  syncBanner();
  if (!banner.hidden && !isPreview) {
    tickTimer = window.setInterval(syncBanner, 60_000);
  }
}

// 5. Inbound Campaign UTM Attribution Passthrough -> Google Play Store `referrer`
function initUtmAttributionPassthrough() {
  const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  const STORAGE_KEY = "quaver_inbound_utm";

  let utm = null;
  try {
    const params = new URLSearchParams(window.location.search);
    const incoming = {};
    for (const key of UTM_KEYS) {
      const val = params.get(key)?.trim();
      if (val && /^[a-zA-Z0-9_.\-]{1,64}$/.test(val)) {
        incoming[key] = val;
      }
    }
    if (incoming.utm_source || incoming.utm_campaign) {
      utm = incoming;
      try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(incoming)); } catch {}
    } else {
      const cached = sessionStorage.getItem(STORAGE_KEY);
      if (cached) utm = JSON.parse(cached);
    }
  } catch {
    return;
  }

  if (!utm || (!utm.utm_source && !utm.utm_campaign)) return;

  document.querySelectorAll('a[href*="play.google.com/store/apps/details"]').forEach((anchor) => {
    try {
      const url = new URL(anchor.href);
      const existingRef = new URLSearchParams(url.searchParams.get("referrer") || "");
      const placementSlot = existingRef.get("utm_medium") || "website_cta";
      const nextRef = new URLSearchParams();
      nextRef.set("utm_source", utm.utm_source || existingRef.get("utm_source") || "website");
      nextRef.set("utm_medium", utm.utm_medium || placementSlot);
      if (utm.utm_campaign) nextRef.set("utm_campaign", utm.utm_campaign);
      nextRef.set("utm_content", utm.utm_content || placementSlot);
      if (utm.utm_term) nextRef.set("utm_term", utm.utm_term);
      url.searchParams.set("referrer", nextRef.toString());
      anchor.href = url.toString();
    } catch {}
  });
}

initLanguageSwitcher();
initUtmAttributionPassthrough();
initPromoBanner();
initThemeToggle();
initSiteNav();
initPracticeConsole();
