import { t, onLangChange, onThemeChange } from "./app.js";

const WORKLET_CODE = `
class QuaverDualStemProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.backL = null;
    this.backR = null;
    this.vocL = null;
    this.vocR = null;
    this.numFrames = 0;
    this.bufSampleRate = sampleRate;

    this.playing = false;
    this.playhead = 0;
    this.pitchRatio = 1.0;
    this.tempo = 1.0;
    this.targetBackGain = 1.0;
    this.targetVocGain = 1.0;
    this.curBackGain = 1.0;
    this.curVocGain = 1.0;

    this.loopActive = true;
    this.boundStart = 0;
    this.boundEnd = 0;
    this.clipMode = false;

    this.grainSize = 2048;
    this.grainPhase = 0;
    this.headOffsetA = 0;
    this.headOffsetB = 0;
    this.reportCounter = 0;

    this.port.onmessage = (e) => {
      const msg = e.data;
      if (msg.type === "buffers") {
        this.backL = msg.backL;
        this.backR = msg.backR;
        this.vocL = msg.vocL;
        this.vocR = msg.vocR;
        this.numFrames = msg.backL ? msg.backL.length : 0;
        this.bufSampleRate = msg.sampleRate || sampleRate;
        this.boundStart = msg.boundStart ?? 0;
        this.boundEnd = msg.boundEnd ?? this.numFrames;
        this.playhead = Math.max(this.boundStart, Math.min(this.boundEnd - 1, msg.playhead ?? this.boundStart));
        this.headOffsetA = 0;
        this.headOffsetB = 0;
      } else if (msg.type === "params") {
        if (typeof msg.playing === "boolean") this.playing = msg.playing;
        if (typeof msg.pitchRatio === "number") this.pitchRatio = msg.pitchRatio;
        if (typeof msg.tempo === "number") this.tempo = msg.tempo;
        if (typeof msg.backGain === "number") this.targetBackGain = msg.backGain;
        if (typeof msg.vocGain === "number") this.targetVocGain = msg.vocGain;
        if (typeof msg.loopActive === "boolean") this.loopActive = msg.loopActive;
        if (typeof msg.boundStart === "number") this.boundStart = msg.boundStart;
        if (typeof msg.boundEnd === "number") this.boundEnd = msg.boundEnd;
        if (typeof msg.clipMode === "boolean") this.clipMode = msg.clipMode;
      } else if (msg.type === "seek") {
        this.playhead = Math.max(0, Math.min(Math.max(0, this.numFrames - 1), msg.frame));
        this.headOffsetA = 0;
        this.headOffsetB = 0;
      }
    };
  }

  sampleStem(arr, pos) {
    const n = this.numFrames;
    if (!arr || n <= 1) return 0;
    let idx = pos;
    if (idx < 0) idx = 0;
    if (idx >= n - 1) idx = n - 1.001;
    const i0 = idx | 0;
    const frac = idx - i0;
    const i1 = i0 + 1 < n ? i0 + 1 : i0;
    return arr[i0] + (arr[i1] - arr[i0]) * frac;
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const outL = out[0];
    const outR = out.length > 1 ? out[1] : out[0];
    const blockLen = outL.length;

    if (!this.playing || !this.backL || this.numFrames < 64) {
      for (let i = 0; i < blockLen; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return true;
    }

    const srScale = this.bufSampleRate / sampleRate;
    const G = this.grainSize;
    const smooth = 0.0025;
    const total = this.numFrames;
    const bStart = Math.max(0, Math.min(total - 32, this.boundStart));
    const bEnd = Math.max(bStart + 32, Math.min(total, this.boundEnd));

    for (let i = 0; i < blockLen; i++) {
      let effPitch = this.pitchRatio;
      let effTempo = this.tempo;
      let effBack = this.targetBackGain;
      let effVoc = this.targetVocGain;

      if (this.clipMode && total > 0) {
        const frac = this.playhead / total;
        if (frac < 0.16) {
          this.playhead = 0.162 * total;
          this.headOffsetA = 0;
          this.headOffsetB = 0;
        } else if (frac >= 0.28 && frac <= 0.62) {
          effBack = 1.0;
          effVoc = 0.0;
          effPitch = Math.pow(2, -2 / 12);
        } else if (frac >= 0.68 && frac <= 0.92) {
          effBack = 0.0;
          effVoc = 1.1;
          effTempo = 0.85;
        }
      }

      this.curBackGain += (effBack - this.curBackGain) * smooth;
      this.curVocGain += (effVoc - this.curVocGain) * smooth;

      const rateStep = effTempo * srScale;
      const pitchStep = effPitch * srScale;

      const phA = this.grainPhase / G;
      const phB = ((this.grainPhase + (G >> 1)) % G) / G;

      if (this.grainPhase === 0) {
        this.headOffsetA = 0;
      }
      if (this.grainPhase === (G >> 1)) {
        this.headOffsetB = 0;
      }

      // Complementary Hann grain weights (wA + wB === 1.0 everywhere)
      const wA = 0.5 * (1.0 - Math.cos(2.0 * Math.PI * phA));
      const wB = 1.0 - wA;

      const posA = this.playhead + this.headOffsetA;
      const posB = this.playhead + this.headOffsetB;

      const bl = this.sampleStem(this.backL, posA) * wA + this.sampleStem(this.backL, posB) * wB;
      const br = this.sampleStem(this.backR, posA) * wA + this.sampleStem(this.backR, posB) * wB;
      const vl = this.sampleStem(this.vocL, posA) * wA + this.sampleStem(this.vocL, posB) * wB;
      const vr = this.sampleStem(this.vocR, posA) * wA + this.sampleStem(this.vocR, posB) * wB;

      outL[i] = bl * this.curBackGain + vl * this.curVocGain;
      outR[i] = br * this.curBackGain + vr * this.curVocGain;

      this.playhead += rateStep;
      this.headOffsetA += pitchStep - rateStep;
      this.headOffsetB += pitchStep - rateStep;
      this.grainPhase = (this.grainPhase + 1) % G;

      if (this.loopActive) {
        if (this.playhead >= bEnd || this.playhead < bStart) {
          this.playhead = bStart;
          this.headOffsetA = 0;
          this.headOffsetB = 0;
        }
      } else if (this.playhead >= total - 2) {
        this.playhead = 0;
        this.headOffsetA = 0;
        this.headOffsetB = 0;
      }
    }

    this.reportCounter += blockLen;
    if (this.reportCounter >= 1024) {
      this.reportCounter = 0;
      this.port.postMessage({ type: "pos", frame: this.playhead });
    }
    return true;
  }
}
registerProcessor("quaver-dual-stem-processor", QuaverDualStemProcessor);
`;

function initStudioLiveWorkbench() {
  const consoleEl = document.getElementById("studio-live-console");
  if (!consoleEl) return;

  const canvas = document.getElementById("sw-acoustic-canvas");
  const ctx = canvas?.getContext("2d");

  const demoTrackBtns = consoleEl.querySelectorAll("[data-demo-track]");
  const openLocalBtn = document.getElementById("open-local-btn");
  const localAudioInput = document.getElementById("local-audio-input");

  const trackStemEl = document.getElementById("sw-track-stem");
  const trackExtEl = document.getElementById("sw-track-ext");
  const trackSubEl = document.getElementById("sw-track-sub");
  const timeCurrentEl = document.getElementById("sw-time-current");
  const timeDurationEl = document.getElementById("sw-time-duration");
  const clipStatusEl = document.getElementById("sw-clip-status");
  const loopZoomBtn = document.getElementById("sw-loop-zoom-btn");
  const clipOverlay = document.getElementById("sw-clip-overlay");

  const loopPillGroup = document.getElementById("sw-loop-pill-group");
  const btnLoopA = document.getElementById("sw-btn-loop-a");
  const btnLoopB = document.getElementById("sw-btn-loop-b");
  const loopATimeEl = document.getElementById("sw-loop-a-time");
  const loopBTimeEl = document.getElementById("sw-loop-b-time");
  const loopClearBtn = document.getElementById("sw-loop-clear-btn");
  const loopToggle = document.getElementById("sw-loop-toggle");
  const quickExtractBtn = document.getElementById("sw-quick-extract-btn");
  const quickExtractLabel = document.getElementById("sw-quick-extract-label");
  const quickExtractDur = document.getElementById("sw-quick-extract-dur");

  const keyBpmPill = document.getElementById("sw-key-bpm-pill");
  const countInToggle = document.getElementById("sw-countin-toggle");
  const fineTuneToggle = document.getElementById("sw-finetune-toggle");
  const fineTuneChevron = document.getElementById("sw-finetune-chevron");
  const centsFaderRow = document.getElementById("sw-cents-fader-row");

  const pitchReadoutBtn = document.getElementById("sw-pitch-readout-btn");
  const centsReadoutBtn = document.getElementById("sw-cents-readout-btn");
  const tempoReadoutBtn = document.getElementById("sw-tempo-readout-btn");
  const pitchReadout = document.getElementById("sw-lcd-pitch");
  const centsReadout = document.getElementById("sw-lcd-cents");
  const tempoReadout = document.getElementById("sw-lcd-tempo");

  const pitchTrack = document.getElementById("sw-pitch-track");
  const centsTrack = document.getElementById("sw-cents-track");
  const tempoTrack = document.getElementById("sw-tempo-track");
  const pitchFill = document.getElementById("sw-pitch-fill");
  const centsFill = document.getElementById("sw-cents-fill");
  const tempoFill = document.getElementById("sw-tempo-fill");
  const pitchNeedle = document.getElementById("sw-pitch-needle");
  const centsNeedle = document.getElementById("sw-cents-needle");
  const tempoNeedle = document.getElementById("sw-tempo-needle");

  const stemTrackEl = document.getElementById("sw-stem-track");
  const modeBtns = consoleEl.querySelectorAll("[data-listen-mode]");
  const guideRowEl = document.getElementById("sw-guide-row");
  const guideTrackEl = document.getElementById("sw-guide-track");
  const guideBtns = consoleEl.querySelectorAll("[data-guide-level]");

  const exportStemEl = document.getElementById("sw-export-stem");
  const exportBtn = document.getElementById("sw-export-btn");
  const exportLabelEl = document.getElementById("sw-export-label");

  const clipModeSelect = document.getElementById("sw-clip-mode-select");
  const auditionBtn = document.getElementById("sw-audition-btn");
  const auditionLabel = document.getElementById("sw-audition-label");
  const auditionIconUse = document.getElementById("sw-audition-icon-use");

  const transportPod = document.getElementById("sw-transport-pod");
  const transportPlay = document.getElementById("sw-transport-play");
  const transportPlaySvg = document.getElementById("sw-transport-play-svg");
  const transportPlayUse = document.getElementById("sw-transport-play-use");
  const transportRewind = document.getElementById("sw-transport-rewind");
  const transportForward = document.getElementById("sw-transport-forward");
  const countInBadge = document.getElementById("sw-countin-badge");

  const WAVE_BARS = 160;
  const SPECTRUM_BANDS = 48;
  const NOTE_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];

  const DEMO_CATALOG = {
    session: {
      stemName: "Studio_Session_120BPM",
      ext: ".m4a",
      sub: "44.1 kHz Dual-Stem · 160-Bar Real PCM",
      baseKeyIdx: 0, // C Major
      baseBpm: 120,
      backingUrl: "./assets/audio/studio-session-backing.m4a",
      vocalsUrl: "./assets/audio/studio-session-vocals.m4a",
      defaultLoop: [3 / 16, 12 / 16],
    },
    acoustic: {
      stemName: "Beary_Fishy_Acoustic_CC0",
      ext: ".m4a",
      sub: "44.1 kHz Live Acoustic · CC0 Public Domain",
      baseKeyIdx: 7, // G Major
      baseBpm: 114,
      backingUrl: "./assets/audio/acoustic-demo-backing.m4a",
      vocalsUrl: "./assets/audio/acoustic-demo-lead.m4a",
      defaultLoop: [3 / 18, 13 / 18],
    },
  };

  let fullWavePeaks = Array.from({ length: WAVE_BARS }, (_, i) => {
    const tNorm = i / (WAVE_BARS - 1);
    return 0.22 + 0.68 * Math.sin(Math.pow(tNorm, 0.75) * Math.PI) * (0.65 + 0.35 * Math.abs(Math.sin(i * 1.41)));
  });

  const specHeights = new Float32Array(SPECTRUM_BANDS);
  const specPeaks = new Float32Array(SPECTRUM_BANDS);
  const specHoldTimers = new Float32Array(SPECTRUM_BANDS);
  const specVelocities = new Float32Array(SPECTRUM_BANDS);
  for (let i = 0; i < SPECTRUM_BANDS; i++) {
    const norm = i / (SPECTRUM_BANDS - 1);
    const h = Math.max(0.08, Math.min(0.82, (0.68 + 0.32 * Math.sin(norm * Math.PI)) * (1 - norm * 0.24) * (0.46 + 0.26 * Math.sin(i * 0.55))));
    specHeights[i] = h * 0.72;
    specPeaks[i] = h * 0.90;
  }

  const state = {
    sourceKey: "session", // "session" | "acoustic" | "local"
    stemName: DEMO_CATALOG.session.stemName,
    ext: DEMO_CATALOG.session.ext,
    subMeta: DEMO_CATALOG.session.sub,
    baseKeyIdx: 0,
    baseBpm: 120,
    durationSec: 16.0,
    sampleRate: 44100,
    totalFrames: 16 * 44100,

    semitones: 0,
    cents: 0,
    fineTuneOpen: true,
    tempo: 1.0,
    loopEnabled: true,
    loopStart: 3 / 16,
    loopEnd: 12 / 16,
    loopZoom: false,
    extractedClip: null,
    clipMode: false,
    countInEnabled: false,
    countInBeat: 0,
    listeningMode: "Original",
    guideLevel: 20,
    playhead: 3 / 16, // 0..1 within active view (full track or extractedClip)
    viewStart: 0,
    viewEnd: 1,
    isPlaying: false,
    justExported: false,
  };

  // Decoded PCM stem cache
  const decodedCache = new Map();
  let activeStems = null; // { backL, backR, vocL, vocR, sampleRate, numFrames, durationSec }

  // WebAudio engine state
  let audioCtx = null;
  let workletReady = false;
  let workletNode = null;
  let analyserNode = null;
  let fftBins = null;
  let countInTimer = null;
  let animRaf = 0;
  let lastFrameMs = 0;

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
      return Math.max(1, (state.extractedClip.endFrac - state.extractedClip.startFrac) * state.durationSec);
    }
    return state.durationSec;
  };

  function computeReal160Peaks(backL, backR, vocL, vocR) {
    const n = backL.length;
    if (n < WAVE_BARS) return fullWavePeaks;
    const block = Math.floor(n / WAVE_BARS);
    const stride = Math.max(1, Math.floor(block / 64));
    const raw = new Float32Array(WAVE_BARS);
    let maxVal = 0.001;
    for (let b = 0; b < WAVE_BARS; b++) {
      const start = b * block;
      const end = Math.min(n, start + block);
      let sumSq = 0;
      let peak = 0;
      let count = 0;
      for (let i = start; i < end; i += stride) {
        const m = 0.5 * ((backL[i] + vocL[i]) + (backR[i] + vocR[i]));
        const a = Math.abs(m);
        if (a > peak) peak = a;
        sumSq += m * m;
        count++;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, count));
      const val = rms * 0.65 + peak * 0.35;
      raw[b] = val;
      if (val > maxVal) maxVal = val;
    }
    return Array.from(raw, (v) => Math.max(0.11, Math.min(0.98, Math.pow(v / maxVal, 0.78))));
  }

  async function decodeArrayBuffer(arrayBuf) {
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (audioCtx) {
      return await audioCtx.decodeAudioData(arrayBuf.slice(0));
    }
    const tmpCtx = new OfflineCtx(2, 44100, 44100);
    return await tmpCtx.decodeAudioData(arrayBuf.slice(0));
  }

  async function loadBuiltInTrack(key) {
    const spec = DEMO_CATALOG[key];
    if (!spec) return;
    if (!decodedCache.has(key)) {
      const [bResp, vResp] = await Promise.all([fetch(spec.backingUrl), fetch(spec.vocalsUrl)]);
      const [bRaw, vRaw] = await Promise.all([bResp.arrayBuffer(), vResp.arrayBuffer()]);
      const [bBuf, vBuf] = await Promise.all([decodeArrayBuffer(bRaw), decodeArrayBuffer(vRaw)]);
      const n = Math.min(bBuf.length, vBuf.length);
      const backL = new Float32Array(bBuf.getChannelData(0).subarray(0, n));
      const backR = new Float32Array((bBuf.numberOfChannels > 1 ? bBuf.getChannelData(1) : bBuf.getChannelData(0)).subarray(0, n));
      const vocL = new Float32Array(vBuf.getChannelData(0).subarray(0, n));
      const vocR = new Float32Array((vBuf.numberOfChannels > 1 ? vBuf.getChannelData(1) : vBuf.getChannelData(0)).subarray(0, n));
      const peaks = computeReal160Peaks(backL, backR, vocL, vocR);
      decodedCache.set(key, {
        backL, backR, vocL, vocR,
        sampleRate: bBuf.sampleRate,
        numFrames: n,
        durationSec: n / bBuf.sampleRate,
        peaks,
      });
    }
    const entry = decodedCache.get(key);
    activeStems = entry;
    fullWavePeaks = entry.peaks;
    state.sourceKey = key;
    state.stemName = spec.stemName;
    state.ext = spec.ext;
    state.subMeta = spec.sub;
    state.baseKeyIdx = spec.baseKeyIdx;
    state.baseBpm = spec.baseBpm;
    state.durationSec = entry.durationSec;
    state.sampleRate = entry.sampleRate;
    state.totalFrames = entry.numFrames;
    state.extractedClip = null;
    state.loopZoom = false;
    state.loopEnabled = true;
    state.loopStart = spec.defaultLoop[0];
    state.loopEnd = spec.defaultLoop[1];
    state.playhead = spec.defaultLoop[0];
    syncZoomViewport(true);
    pushBuffersToWorklet();
    renderState();
  }

  // Separate local stereo audio file into vocal-band center vs stereo backing right in browser RAM
  async function loadLocalUserFile(file) {
    if (!file) return;
    const raw = await file.arrayBuffer();
    const audioBuf = await decodeArrayBuffer(raw);
    const n = audioBuf.length;
    const sr = audioBuf.sampleRate;
    const ch0 = audioBuf.getChannelData(0);
    const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;

    const backL = new Float32Array(n);
    const backR = new Float32Array(n);
    const vocL = new Float32Array(n);
    const vocR = new Float32Array(n);

    // One-pole vocal band-pass isolator (260 Hz .. 4000 Hz) on center Mid channel
    const hpAlpha = Math.exp((-2 * Math.PI * 260) / sr);
    const lpAlpha = Math.exp((-2 * Math.PI * 4000) / sr);
    let lpLow = 0;
    let lpHigh = 0;
    for (let i = 0; i < n; i++) {
      const l = ch0[i];
      const r = ch1[i];
      const mid = 0.5 * (l + r);
      lpLow = lpLow * hpAlpha + mid * (1 - hpAlpha);
      const hp = mid - lpLow;
      lpHigh = lpHigh * lpAlpha + hp * (1 - lpAlpha);
      const vocMid = lpHigh * 0.88;
      vocL[i] = vocMid;
      vocR[i] = vocMid;
      backL[i] = l - vocMid;
      backR[i] = r - vocMid;
    }

    const dotIdx = file.name.lastIndexOf(".");
    const stemName = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
    const ext = dotIdx > 0 ? file.name.slice(dotIdx) : "";

    activeStems = {
      backL, backR, vocL, vocR,
      sampleRate: sr,
      numFrames: n,
      durationSec: n / sr,
    };
    fullWavePeaks = computeReal160Peaks(backL, backR, vocL, vocR);
    state.sourceKey = "local";
    state.stemName = stemName;
    state.ext = ext;
    state.subMeta = `${(sr / 1000).toFixed(1)} kHz Local Browser Decode · Zero Upload`;
    state.baseKeyIdx = 0;
    state.baseBpm = 120;
    state.durationSec = n / sr;
    state.sampleRate = sr;
    state.totalFrames = n;
    state.extractedClip = null;
    state.loopZoom = false;
    state.loopEnabled = true;
    state.loopStart = 0.18;
    state.loopEnd = 0.58;
    state.playhead = 0.18;
    syncZoomViewport(true);
    pushBuffersToWorklet();
    renderState();
  }

  function computeStemGains() {
    if (state.listeningMode === "Vocals") return [0.0, 1.08];
    if (state.listeningMode === "Backing") {
      return [1.0, (state.guideLevel / 100) * 1.0];
    }
    return [1.0, 1.0];
  }

  function computeFrameBounds() {
    const total = activeStems ? activeStems.numFrames : state.totalFrames;
    if (state.extractedClip) {
      return [
        Math.floor(state.extractedClip.startFrac * total),
        Math.floor(state.extractedClip.endFrac * total),
      ];
    }
    if (state.loopEnabled && !state.clipMode) {
      return [
        Math.floor(state.loopStart * total),
        Math.floor(state.loopEnd * total),
      ];
    }
    return [0, total];
  }

  function localPlayheadToGlobalFrame() {
    const total = activeStems ? activeStems.numFrames : state.totalFrames;
    if (state.extractedClip) {
      const gFrac = state.extractedClip.startFrac + state.playhead * (state.extractedClip.endFrac - state.extractedClip.startFrac);
      return Math.floor(gFrac * total);
    }
    return Math.floor(state.playhead * total);
  }

  function pushBuffersToWorklet() {
    if (!workletNode || !activeStems) return;
    const [bStart, bEnd] = computeFrameBounds();
    workletNode.port.postMessage({
      type: "buffers",
      backL: activeStems.backL,
      backR: activeStems.backR,
      vocL: activeStems.vocL,
      vocR: activeStems.vocR,
      sampleRate: activeStems.sampleRate,
      boundStart: bStart,
      boundEnd: bEnd,
      playhead: localPlayheadToGlobalFrame(),
    });
    pushParamsToWorklet();
  }

  function pushParamsToWorklet() {
    if (!workletNode) return;
    const totalSemis = state.semitones + state.cents / 100;
    const pitchRatio = Math.pow(2, totalSemis / 12);
    const [backGain, vocGain] = computeStemGains();
    const [bStart, bEnd] = computeFrameBounds();
    const loopActive = Boolean(state.extractedClip || (state.loopEnabled && !state.clipMode));
    workletNode.port.postMessage({
      type: "params",
      playing: state.isPlaying,
      pitchRatio,
      tempo: state.tempo,
      backGain,
      vocGain,
      loopActive,
      boundStart: bStart,
      boundEnd: bEnd,
      clipMode: state.clipMode,
    });
  }

  function seekWorklet() {
    if (!workletNode) return;
    workletNode.port.postMessage({ type: "seek", frame: localPlayheadToGlobalFrame() });
  }

  async function ensureAudioEngine() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === "suspended") {
      try { await audioCtx.resume(); } catch {}
    }
    if (!workletReady && audioCtx.audioWorklet) {
      const blob = new Blob([WORKLET_CODE], { type: "application/javascript" });
      const blobUrl = URL.createObjectURL(blob);
      try {
        await audioCtx.audioWorklet.addModule(blobUrl);
        workletReady = true;
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
      workletNode = new AudioWorkletNode(audioCtx, "quaver-dual-stem-processor", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      analyserNode = audioCtx.createAnalyser();
      analyserNode.fftSize = 2048;
      analyserNode.smoothingTimeConstant = 0.62;
      fftBins = new Float32Array(analyserNode.frequencyBinCount);

      workletNode.connect(analyserNode);
      analyserNode.connect(audioCtx.destination);

      workletNode.port.onmessage = (e) => {
        if (e.data?.type === "pos" && activeStems && state.isPlaying) {
          const gFrac = Math.max(0, Math.min(1, e.data.frame / Math.max(1, activeStems.numFrames)));
          if (state.extractedClip) {
            const span = Math.max(0.02, state.extractedClip.endFrac - state.extractedClip.startFrac);
            state.playhead = Math.max(0, Math.min(1, (gFrac - state.extractedClip.startFrac) / span));
          } else {
            state.playhead = gFrac;
          }
        }
      };
      if (activeStems) {
        pushBuffersToWorklet();
      }
    }
    if (!activeStems) {
      await loadBuiltInTrack(state.sourceKey === "acoustic" ? "acoustic" : "session");
    }
    return true;
  }

  const playCountInClick = (accent) => {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1240 : 880, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.16 : 0.10, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  };

  // Canvas Palette & Drawing
  const resolveCanvasPalette = () => {
    const cs = getComputedStyle(consoleEl);
    return {
      primary: cs.getPropertyValue("--primary").trim() || "#7a3e70",
      loopAccent: cs.getPropertyValue("--loop-accent").trim() || "#c58b00",
      mutedBar: cs.getPropertyValue("--border-strong").trim() || "#887880",
      borderSubtle: cs.getPropertyValue("--border-subtle").trim() || "#ccc",
      cut: cs.getPropertyValue("--clip-cut").trim() || "#b3261e",
      back: cs.getPropertyValue("--clip-back").trim() || "#006c4c",
      vocal: cs.getPropertyValue("--clip-vocal").trim() || "#7a5900",
    };
  };

  let palette = resolveCanvasPalette();
  onThemeChange(() => {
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
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;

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

    if (state.clipMode) {
      [
        { s: 0.0, e: 0.16, color: palette.cut },
        { s: 0.28, e: 0.62, color: palette.back },
        { s: 0.68, e: 0.92, color: palette.vocal },
      ].forEach((seg) => {
        const sx0 = Math.max(padX, toX(seg.s));
        const sx1 = Math.min(cssW - padX, toX(seg.e));
        if (sx1 > sx0 + 2) {
          ctx.fillStyle = seg.color;
          drawRoundedRect(ctx, sx0, 4, sx1 - sx0, 3.2, 1.6);
        }
      });
    }

    // Route C 48-Band 2048-FFT Live Spectrum + Floating Peak-Hold Dots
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
        ctx.globalAlpha = state.isPlaying ? 0.32 : 0.18;
        ctx.fillStyle = palette.primary;
        drawRoundedRect(ctx, bx, deckBottom - bh, specBarW, bh, specBarW / 2);
        ctx.restore();
      }
      if (pk > 0.03) {
        const py = Math.max(baselineY + 1.5, deckBottom - 1.8 - pk * deckUsable);
        ctx.save();
        ctx.globalAlpha = state.isPlaying ? 0.68 : 0.38;
        ctx.fillStyle = palette.primary;
        drawRoundedRect(ctx, bx, py, specBarW, 1.8, 0.9);
        ctx.restore();
      }
    }

    // Real 160-Bar Decoded PCM Waveform + Optical Mirror Reflection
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

      const grad = ctx.createLinearGradient(0, baselineY + 1, 0, baselineY + 1 + reflH);
      grad.addColorStop(0, barColor);
      grad.addColorStop(1, "transparent");
      ctx.globalAlpha = isPlayed ? 0.24 : (inLoop ? 0.20 : 0.11);
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, x, baselineY + 1.2, barW, reflH, barW / 2);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = palette.borderSubtle;
    ctx.fillRect(padX, baselineY, usableW, 0.9);
    ctx.restore();

    if (showLoop) {
      const drawFlag = (frac, label) => {
        if (frac < vStart - 0.02 || frac > vEnd + 0.02) return;
        const fx = Math.max(padX + 7, Math.min(cssW - padX - 7, toX(frac)));
        ctx.save();
        ctx.fillStyle = palette.loopAccent;
        ctx.fillRect(fx - 0.9, topPinReserve - 1, 1.8, baselineY - topPinReserve + 2);
        drawRoundedRect(ctx, fx - 7.5, 1, 15, 13, 3.5);
        const isDark = document.documentElement.dataset.theme === "dark" ||
          (!document.documentElement.dataset.theme && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
        ctx.fillStyle = isDark ? "#261c00" : "#ffffff";
        ctx.font = "800 9px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, fx, 7.8);
        ctx.restore();
      };
      drawFlag(state.loopStart, "A");
      drawFlag(state.loopEnd, "B");
    }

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
    trackEl?.setAttribute("aria-valuenow", String(val));
  };

  function renderState() {
    palette = resolveCanvasPalette();

    demoTrackBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.demoTrack === state.sourceKey));
    });
    openLocalBtn?.setAttribute("aria-pressed", String(state.sourceKey === "local"));

    if (centsFaderRow) centsFaderRow.hidden = !state.fineTuneOpen;
    fineTuneToggle?.setAttribute("aria-expanded", String(state.fineTuneOpen));
    if (fineTuneChevron) fineTuneChevron.textContent = state.fineTuneOpen ? "▴" : "▾";

    const pitchModified = state.semitones !== 0 || (!state.fineTuneOpen && state.cents !== 0);
    const stText = state.semitones === 0 && state.cents === 0
      ? t("console.original")
      : `${state.semitones > 0 ? "+" : ""}${state.semitones} ST${!state.fineTuneOpen && state.cents !== 0 ? ` ${state.cents > 0 ? "+" : ""}${state.cents}\u00A2` : ""}`;
    if (pitchReadout) pitchReadout.textContent = stText;
    pitchReadoutBtn?.setAttribute("data-modified", String(pitchModified));

    if (centsReadout) centsReadout.textContent = `${state.cents > 0 ? "+" : ""}${state.cents} \u00A2`;
    centsReadoutBtn?.setAttribute("data-modified", String(state.cents !== 0));

    if (tempoReadout) tempoReadout.textContent = `${state.tempo.toFixed(2)}x`;
    tempoReadoutBtn?.setAttribute("data-modified", String(Math.abs(state.tempo - 1.0) > 0.004));

    updateFaderVisual(pitchTrack, pitchFill, pitchNeedle, -12, 12, 0, state.semitones);
    updateFaderVisual(centsTrack, centsFill, centsNeedle, -50, 50, 0, state.cents);
    updateFaderVisual(tempoTrack, tempoFill, tempoNeedle, 50, 150, 100, Math.round(state.tempo * 100));

    consoleEl.querySelectorAll("[data-anchor-target='pitch']").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.anchorVal) === state.semitones);
    });
    consoleEl.querySelectorAll("[data-anchor-target='cents']").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.anchorVal) === state.cents);
    });
    consoleEl.querySelectorAll("[data-anchor-target='tempo']").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.anchorVal) === Math.round(state.tempo * 100));
    });

    if (keyBpmPill) {
      const baseNote = NOTE_NAMES[state.baseKeyIdx];
      const targetNote = NOTE_NAMES[(((state.baseKeyIdx + state.semitones) % 12) + 12) % 12];
      const targetBpm = Math.round(state.baseBpm * state.tempo);
      const keyPart = state.semitones === 0 ? `Key ${baseNote}` : `${baseNote} \u2192 ${targetNote}`;
      const bpmPart = Math.abs(state.tempo - 1) < 0.005 ? `${state.baseBpm} BPM` : `${state.baseBpm} \u2192 ${targetBpm} BPM`;
      keyBpmPill.textContent = `${keyPart} \u00B7 ${bpmPart}`;
    }
    countInToggle?.setAttribute("aria-pressed", String(state.countInEnabled));

    const activeDur = getActiveDurationSec();
    if (trackStemEl) trackStemEl.textContent = state.extractedClip ? `${state.stemName}_clip` : state.stemName;
    if (trackExtEl) trackExtEl.textContent = state.ext;
    if (trackSubEl) trackSubEl.textContent = state.subMeta;
    if (timeCurrentEl) timeCurrentEl.textContent = formatTime(state.playhead * activeDur);
    if (timeDurationEl) timeDurationEl.textContent = formatTime(activeDur);

    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    loopPillGroup?.setAttribute("data-loop-active", String(showLoop));
    loopToggle?.setAttribute("aria-pressed", String(showLoop));
    if (loopATimeEl) loopATimeEl.textContent = formatTime(state.loopStart * state.durationSec);
    if (loopBTimeEl) loopBTimeEl.textContent = formatTime(state.loopEnd * state.durationSec);
    if (loopClearBtn) loopClearBtn.hidden = !showLoop;
    if (loopZoomBtn) {
      loopZoomBtn.hidden = !showLoop;
      loopZoomBtn.setAttribute("aria-pressed", String(showLoop && state.loopZoom));
    }

    if (quickExtractBtn) {
      const canExtract = !state.clipMode && (state.loopEnabled || state.extractedClip !== null);
      quickExtractBtn.hidden = !canExtract;
      if (canExtract) {
        if (state.extractedClip) {
          quickExtractLabel.textContent = `\u2190 ${t("console.backFullTrack")}`;
          quickExtractDur.textContent = formatTime(state.durationSec);
        } else {
          quickExtractLabel.textContent = t("console.extractClip");
          quickExtractDur.textContent = formatTime(Math.max(1, (state.loopEnd - state.loopStart) * state.durationSec));
        }
      }
    }

    if (clipModeSelect) clipModeSelect.value = state.clipMode ? "clip" : "classic";
    if (clipOverlay) clipOverlay.hidden = !state.clipMode;
    if (clipStatusEl) {
      clipStatusEl.hidden = !state.clipMode;
      clipStatusEl.textContent = `${state.semitones > 0 ? "+" : ""}${state.semitones} ST \u00B7 ${state.tempo.toFixed(2)}x`;
    }

    const aiPillTextEl = document.getElementById("sw-ai-pill-text");
    const aiPillIcoEl = document.getElementById("sw-ai-pill-ico");
    const isLocalPreview = state.sourceKey === "local";
    if (aiPillTextEl) {
      aiPillTextEl.textContent = isLocalPreview ? t("console.webPreviewAi") : t("console.aiReady");
    }
    if (aiPillIcoEl) {
      aiPillIcoEl.style.display = isLocalPreview ? "none" : "";
    }

    const modes = ["Original", "Backing", "Vocals"];
    stemTrackEl?.style.setProperty("--seg-index", String(Math.max(0, modes.indexOf(state.listeningMode))));
    modeBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.listenMode === state.listeningMode));
      if (btn.dataset.listenMode === "Backing") {
        const rawBacking = t("console.modeBacking");
        btn.textContent = isLocalPreview ? rawBacking.replace(/\s*[·•]\s*(AI|IA|KI|ИИ|الذكاء).*$/i, "") : rawBacking;
      }
    });

    if (guideRowEl) guideRowEl.hidden = state.listeningMode !== "Backing";
    const guides = [0, 20, 40];
    guideTrackEl?.style.setProperty("--seg-index", String(Math.max(0, guides.indexOf(state.guideLevel))));
    guideBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(Number(btn.dataset.guideLevel) === state.guideLevel));
    });

    const activeTransport = state.isPlaying || state.countInBeat > 0;
    auditionBtn?.setAttribute("aria-pressed", String(activeTransport));
    if (auditionLabel) auditionLabel.textContent = activeTransport ? t("console.stopAudition") : t("console.audition");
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

    if (exportLabelEl) exportLabelEl.textContent = state.justExported ? t("console.saved") : t("console.export");
    if (exportStemEl) {
      const slugBase = state.stemName.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
      const scopeSlug = state.clipMode ? "edited_3clips" : (state.extractedClip || showLoop ? "clip" : "full");
      const stSlug = `${state.semitones >= 0 ? "+" : ""}${state.semitones}st${state.cents !== 0 ? `_${state.cents > 0 ? "+" : ""}${state.cents}c` : ""}`;
      const tempoSlug = `${Math.round(state.tempo * 100)}pct`;
      exportStemEl.textContent = `${slugBase}_${stSlug}_${tempoSlug}_${state.listeningMode.toLowerCase()}_${scopeSlug}`;
    }

    pushParamsToWorklet();
    drawAcousticCanvas();
  }

  // Real 2048-FFT AnalyserNode 60fps loop
  function tickSpectrumFrame(nowMs) {
    if (!state.isPlaying) {
      animRaf = 0;
      return;
    }
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;

    if (timeCurrentEl) {
      timeCurrentEl.textContent = formatTime(state.playhead * getActiveDurationSec());
    }

    if (analyserNode && fftBins && audioCtx) {
      analyserNode.getFloatFrequencyData(fftBins);
      const binHz = audioCtx.sampleRate / analyserNode.fftSize;
      const nyq = fftBins.length - 1;
      const logMin = Math.log(48);
      const logSpan = Math.log(12500) - logMin;
      const attack = 1 - Math.exp(-dt * 32);
      const decay = 1 - Math.exp(-dt * 9);

      for (let b = 0; b < SPECTRUM_BANDS; b++) {
        const f0 = Math.exp(logMin + (logSpan * b) / SPECTRUM_BANDS);
        const f1 = Math.exp(logMin + (logSpan * (b + 1)) / SPECTRUM_BANDS);
        const k0 = Math.max(1, Math.min(nyq, Math.floor(f0 / binHz)));
        const k1 = Math.max(k0, Math.min(nyq, Math.ceil(f1 / binHz)));
        let maxDb = -100;
        for (let k = k0; k <= k1; k++) {
          if (fftBins[k] > maxDb) maxDb = fftBins[k];
        }
        const normPos = b / (SPECTRUM_BANDS - 1);
        const tilt = -3.0 * Math.exp(-normPos * 4.0) + normPos * 8.0;
        const target = Math.max(0, Math.min(0.98, Math.pow(Math.max(0, (maxDb + tilt + 86) / 62), 1.25)));

        const cur = specHeights[b];
        const next = target > cur ? cur + (target - cur) * attack : cur + (target - cur) * decay;
        specHeights[b] = next;

        if (next >= specPeaks[b]) {
          specPeaks[b] = next;
          specHoldTimers[b] = 0.062;
          specVelocities[b] = 0;
        } else if (specHoldTimers[b] > 0) {
          specHoldTimers[b] = Math.max(0, specHoldTimers[b] - dt);
        } else {
          specVelocities[b] += dt * 0.95;
          specPeaks[b] = Math.max(0, specPeaks[b] - specVelocities[b] * dt);
        }
      }
    }

    drawAcousticCanvas();
    animRaf = requestAnimationFrame(tickSpectrumFrame);
  }

  function stopPlayback() {
    state.isPlaying = false;
    state.countInBeat = 0;
    if (countInTimer) { clearTimeout(countInTimer); countInTimer = null; }
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    lastFrameMs = 0;
    renderState();
  }

  async function togglePlayback() {
    if (state.isPlaying || state.countInBeat > 0) {
      stopPlayback();
      return;
    }
    const ok = await ensureAudioEngine();
    if (!ok) return;

    const startNow = () => {
      state.countInBeat = 0;
      state.isPlaying = true;
      lastFrameMs = 0;
      seekWorklet();
      renderState();
      animRaf = requestAnimationFrame(tickSpectrumFrame);
    };

    if (state.countInEnabled) {
      let beat = 1;
      const beatMs = Math.max(210, Math.round((60000 / state.baseBpm) / state.tempo));
      const stepBeat = () => {
        if (beat > 4) {
          startNow();
          return;
        }
        state.countInBeat = beat;
        playCountInClick(beat === 1);
        renderState();
        beat += 1;
        countInTimer = window.setTimeout(stepBeat, beatMs);
      };
      stepBeat();
    } else {
      startNow();
    }
  }

  // Bind Vernier Scale Faders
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
    const end = () => { dragging = false; };
    trackEl.addEventListener("pointerup", end);
    trackEl.addEventListener("pointercancel", end);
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
  centsReadoutBtn?.addEventListener("click", () => { state.cents = 0; renderState(); });
  tempoReadoutBtn?.addEventListener("click", () => { state.tempo = 1.0; renderState(); });
  fineTuneToggle?.addEventListener("click", () => { state.fineTuneOpen = !state.fineTuneOpen; renderState(); });
  countInToggle?.addEventListener("click", () => { state.countInEnabled = !state.countInEnabled; renderState(); });

  // Canvas Direct Scrubbing & Loop Pin Dragging
  if (canvas) {
    let dragKind = null;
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
      if (showLoop && Math.abs(e.clientX - fracToClientX(state.loopStart)) <= 14) dragKind = "a";
      else if (showLoop && Math.abs(e.clientX - fracToClientX(state.loopEnd)) <= 14) dragKind = "b";
      else dragKind = "playhead";

      canvas.setPointerCapture?.(e.pointerId);
      const f = xToFrac(e.clientX);
      if (dragKind === "a") state.loopStart = Math.min(state.loopEnd - 0.08, f);
      else if (dragKind === "b") state.loopEnd = Math.max(state.loopStart + 0.08, f);
      else {
        state.playhead = f;
        seekWorklet();
      }
      renderState();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!dragKind) return;
      const f = xToFrac(e.clientX);
      if (dragKind === "a") state.loopStart = Math.min(state.loopEnd - 0.08, f);
      else if (dragKind === "b") state.loopEnd = Math.max(state.loopStart + 0.08, f);
      else {
        state.playhead = f;
        seekWorklet();
      }
      renderState();
    });

    const endCanvas = () => { dragKind = null; };
    canvas.addEventListener("pointerup", endCanvas);
    canvas.addEventListener("pointercancel", endCanvas);
    window.addEventListener("resize", drawAcousticCanvas);
  }

  function getTargetViewport() {
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    if (showLoop && state.loopZoom) {
      const mid = (state.loopStart + state.loopEnd) * 0.5;
      const span = Math.max(0.32, Math.min(0.68, (state.loopEnd - state.loopStart) * 1.4));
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

  btnLoopA?.addEventListener("click", () => {
    if (state.extractedClip) return;
    state.clipMode = false;
    state.loopEnabled = true;
    if (state.playhead < state.loopEnd - 0.06) state.loopStart = state.playhead;
    else { state.playhead = state.loopStart; seekWorklet(); }
    renderState();
  });

  btnLoopB?.addEventListener("click", () => {
    if (state.extractedClip) return;
    state.clipMode = false;
    state.loopEnabled = true;
    if (state.playhead > state.loopStart + 0.06) state.loopEnd = state.playhead;
    else { state.playhead = state.loopStart; seekWorklet(); }
    renderState();
  });

  loopClearBtn?.addEventListener("click", () => {
    state.loopEnabled = false;
    state.loopZoom = false;
    syncZoomViewport(true);
    renderState();
  });

  loopToggle?.addEventListener("click", () => {
    if (state.extractedClip) state.extractedClip = null;
    state.clipMode = false;
    state.loopEnabled = !state.loopEnabled;
    if (!state.loopEnabled) state.loopZoom = false;
    if (state.loopEnabled && (state.playhead < state.loopStart || state.playhead > state.loopEnd)) {
      state.playhead = state.loopStart;
      seekWorklet();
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
    seekWorklet();
    renderState();
  });

  demoTrackBtns.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const key = btn.dataset.demoTrack;
      await loadBuiltInTrack(key);
    });
  });

  openLocalBtn?.addEventListener("click", () => localAudioInput?.click());
  localAudioInput?.addEventListener("change", async () => {
    const f = localAudioInput.files?.[0];
    if (f) await loadLocalUserFile(f);
    localAudioInput.value = "";
  });

  auditionBtn?.addEventListener("click", togglePlayback);
  transportPlay?.addEventListener("click", togglePlayback);

  transportRewind?.addEventListener("click", () => {
    const activeDur = getActiveDurationSec();
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    const next = state.playhead - 5 / activeDur;
    state.playhead = showLoop ? Math.max(state.loopStart, next) : Math.max(0, next);
    seekWorklet();
    renderState();
  });

  transportForward?.addEventListener("click", () => {
    const activeDur = getActiveDurationSec();
    const showLoop = state.loopEnabled && !state.clipMode && !state.extractedClip;
    const next = state.playhead + 5 / activeDur;
    state.playhead = showLoop ? Math.min(state.loopEnd, next) : Math.min(1, next);
    seekWorklet();
    renderState();
  });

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

  let exportTimer = null;
  exportBtn?.addEventListener("click", () => {
    if (exportTimer) clearTimeout(exportTimer);
    state.justExported = true;
    exportBtn.classList.add("is-exported");
    renderState();
    exportTimer = window.setTimeout(() => {
      state.justExported = false;
      exportBtn.classList.remove("is-exported");
      renderState();
    }, 1600);
  });

  onLangChange(renderState);
  renderState();

  // Pre-decode default multi-stem track in background so real 160-bar PCM waveform appears immediately
  loadBuiltInTrack("session").catch(() => {});
}

initStudioLiveWorkbench();
