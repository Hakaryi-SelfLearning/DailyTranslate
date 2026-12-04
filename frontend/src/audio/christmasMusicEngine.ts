import {
  buildThreeHourPlaylist,
  noteToFreq,
  sumBeats,
  TARGET_PLAYLIST_SECONDS,
  type InstrumentTimbre,
  type NoteTuple,
  type PlaylistTrack,
} from "./christmasSongs";

export type RepeatMode = "session" | "loop-all" | "loop-one";

export interface MusicPlayerState {
  isPlaying: boolean;
  currentIndex: number;
  trackElapsedSec: number;
  sessionElapsedSec: number;
  totalSessionSec: number;
  volume: number; // 0..1
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  tracks: readonly PlaylistTrack[];
  currentTrack: PlaylistTrack;
}

const STORAGE_KEY = "dailytranslate_christmas_music_v1";

interface SavedPrefs {
  volume?: number;
  muted?: boolean;
  shuffle?: boolean;
  repeatMode?: RepeatMode;
  currentIndex?: number;
}

function loadPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedPrefs;
  } catch {
    return {};
  }
}

function savePrefs(prefs: SavedPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

interface ScheduledNote {
  startBeat: number;
  durationBeats: number;
  freq: number;
  velocity: number;
  isBass: boolean;
}

function compileSequence(notes: readonly NoteTuple[], isBass: boolean): { events: ScheduledNote[]; totalBeats: number } {
  const events: ScheduledNote[] = [];
  let cursor = 0;
  for (const [note, beats, vel] of notes) {
    const freq = noteToFreq(note);
    if (freq !== null) {
      events.push({
        startBeat: cursor,
        durationBeats: beats,
        freq,
        velocity: vel ?? (isBass ? 0.45 : 0.8),
        isBass,
      });
    }
    cursor += beats;
  }
  return { events, totalBeats: cursor };
}

function createWarmImpulse(ctx: AudioContext, durationSec = 2.1): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const decay = Math.pow(1 - t, 2.6);
      const white = Math.random() * 2 - 1;
      // Simple one-pole lowpass so reverb tail sounds warm, not metallic
      lp = lp * 0.72 + white * 0.28;
      data[i] = lp * decay * 0.45;
    }
  }
  return buffer;
}

class ChristmasMusicEngine {
  private readonly tracks: PlaylistTrack[];
  private readonly listeners = new Set<(state: MusicPlayerState) => void>();

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;

  private isPlaying = false;
  private currentIndex = 0;
  private volume = 0.35;
  private muted = false;
  private shuffle = false;
  private repeatMode: RepeatMode = "loop-all";
  private isDucked = false;

  private schedulerTimer: number | null = null;
  private uiTimer: number | null = null;

  private trackStartCtxTime = 0;
  private trackPausedOffsetSec = 0;
  private scheduledUpToSec = 0;

  // Precomputed note timeline for the active track
  private activeTimeline: Array<{ timeSec: number; durationSec: number; freq: number; gain: number; isBass: boolean; cycle: number }> = [];

  constructor() {
    this.tracks = buildThreeHourPlaylist();
    const prefs = loadPrefs();
    if (typeof prefs.volume === "number" && prefs.volume >= 0 && prefs.volume <= 1) {
      this.volume = prefs.volume;
    }
    if (typeof prefs.muted === "boolean") this.muted = prefs.muted;
    if (typeof prefs.shuffle === "boolean") this.shuffle = prefs.shuffle;
    if (prefs.repeatMode === "session" || prefs.repeatMode === "loop-all" || prefs.repeatMode === "loop-one") {
      this.repeatMode = prefs.repeatMode;
    }
    if (typeof prefs.currentIndex === "number" && prefs.currentIndex >= 0 && prefs.currentIndex < this.tracks.length) {
      this.currentIndex = prefs.currentIndex;
    }
    this.prepareTimeline(this.tracks[this.currentIndex]);
  }

  private ensureAudioContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.25;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;

    const duck = ctx.createGain();
    duck.gain.value = this.isDucked ? 0.22 : 1.0;

    const dry = ctx.createGain();
    dry.gain.value = 0.82;

    const wet = ctx.createGain();
    wet.gain.value = 0.24;

    const convolver = ctx.createConvolver();
    convolver.buffer = createWarmImpulse(ctx, 2.1);

    dry.connect(compressor);
    wet.connect(convolver);
    convolver.connect(compressor);

    compressor.connect(duck);
    duck.connect(master);
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = master;
    this.duckGain = duck;
    this.dryGain = dry;
    this.wetGain = wet;

    return ctx;
  }

  private prepareTimeline(track: PlaylistTrack): void {
    const { song, cycles, durationSec } = track;
    const secPerBeat = 60 / song.bpm;
    const mel = compileSequence(song.melody, false);
    const bas = compileSequence(song.bass, true);
    const cycleBeats = Math.max(mel.totalBeats, sumBeats(song.bass), 1);
    const cycleSec = cycleBeats * secPerBeat;

    const timeline: typeof this.activeTimeline = [];
    for (let c = 0; c < cycles; c++) {
      const cycleOffsetSec = c * cycleSec;
      for (const ev of mel.events) {
        const t = cycleOffsetSec + ev.startBeat * secPerBeat;
        if (t >= durationSec - 0.15) break;
        timeline.push({
          timeSec: t,
          durationSec: Math.min(ev.durationBeats * secPerBeat, durationSec - t),
          freq: ev.freq,
          gain: ev.velocity,
          isBass: false,
          cycle: c,
        });
      }
      for (const ev of bas.events) {
        const t = cycleOffsetSec + ev.startBeat * secPerBeat;
        if (t >= durationSec - 0.15) break;
        timeline.push({
          timeSec: t,
          durationSec: Math.min(ev.durationBeats * secPerBeat, durationSec - t),
          freq: ev.freq,
          gain: ev.velocity,
          isBass: true,
          cycle: c,
        });
      }
    }

    timeline.sort((a, b) => a.timeSec - b.timeSec);
    this.activeTimeline = timeline;
  }

  private triggerVoice(
    ctx: AudioContext,
    when: number,
    durationSec: number,
    freq: number,
    velocity: number,
    timbre: InstrumentTimbre,
    isBass: boolean,
    cycle: number
  ): void {
    if (!this.dryGain || !this.wetGain) return;

    const noteGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";

    const osc1 = ctx.createOscillator();
    let osc2: OscillatorNode | null = null;
    let osc2Gain: GainNode | null = null;

    const peak = (isBass ? 0.13 : 0.2) * velocity;
    let attack = 0.018;
    let release = Math.min(0.45, durationSec * 0.45);
    let sustainFactor = 0.55;

    if (isBass) {
      osc1.type = "triangle";
      osc1.frequency.setValueAtTime(freq, when);
      filter.frequency.setValueAtTime(620, when);
      attack = 0.04;
      sustainFactor = 0.65;
      release = Math.min(0.6, durationSec * 0.5);
    } else if (timbre === "celesta") {
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq, when);
      osc2 = ctx.createOscillator();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(freq * 2, when);
      osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.24, when);
      filter.frequency.setValueAtTime(3200, when);
      attack = 0.012;
      sustainFactor = 0.3;
    } else if (timbre === "musicbox") {
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq * 2, when); // bright music-box register
      osc2 = ctx.createOscillator();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(freq * 4, when);
      osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.12, when);
      filter.frequency.setValueAtTime(3600, when);
      attack = 0.008;
      sustainFactor = 0.22;
    } else if (timbre === "rhodes") {
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq, when);
      osc2 = ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 2, when);
      osc2.detune.setValueAtTime(3, when);
      osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.16, when);
      filter.frequency.setValueAtTime(1700, when);
      attack = 0.025;
      sustainFactor = 0.52;
    } else if (timbre === "strings") {
      osc1.type = "triangle";
      osc1.frequency.setValueAtTime(freq, when);
      osc1.detune.setValueAtTime(-4, when);
      osc2 = ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq, when);
      osc2.detune.setValueAtTime(4, when);
      osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.7, when);
      filter.frequency.setValueAtTime(1450, when);
      attack = 0.11;
      sustainFactor = 0.78;
      release = 0.45;
    } else {
      // piano
      osc1.type = "triangle";
      osc1.frequency.setValueAtTime(freq, when);
      osc2 = ctx.createOscillator();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(freq * 2, when);
      osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.18, when);
      filter.frequency.setValueAtTime(2100, when);
      attack = 0.014;
      sustainFactor = 0.42;
    }

    // Subtle octave shimmer on later cycles for musical variation
    if (!isBass && cycle % 2 === 1 && !osc2 && timbre !== "musicbox") {
      osc2 = ctx.createOscillator();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(freq * 2, when);
      osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.1, when);
    }

    const effectiveDur = Math.max(0.12, durationSec);
    const stopAt = when + effectiveDur + release;

    noteGain.gain.setValueAtTime(0.0001, when);
    noteGain.gain.linearRampToValueAtTime(peak, when + attack);
    noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * sustainFactor), when + Math.max(attack + 0.05, effectiveDur * 0.75));
    noteGain.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    osc1.connect(filter);
    if (osc2 && osc2Gain) {
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
    }

    filter.connect(noteGain);
    noteGain.connect(this.dryGain);
    noteGain.connect(this.wetGain);

    osc1.start(when);
    osc1.stop(stopAt + 0.03);
    if (osc2) {
      osc2.start(when);
      osc2.stop(stopAt + 0.03);
    }
  }

  private scheduleAhead = (): void => {
    if (!this.isPlaying || !this.ctx) return;
    const ctx = this.ctx;
    const track = this.tracks[this.currentIndex];
    const elapsed = ctx.currentTime - this.trackStartCtxTime;

    if (elapsed >= track.durationSec) {
      this.handleTrackEnded();
      return;
    }

    const lookAheadSec = 0.35;
    const windowEnd = Math.min(elapsed + lookAheadSec, track.durationSec);

    if (windowEnd > this.scheduledUpToSec) {
      for (const ev of this.activeTimeline) {
        if (ev.timeSec >= this.scheduledUpToSec && ev.timeSec < windowEnd) {
          const when = this.trackStartCtxTime + ev.timeSec;
          if (when >= ctx.currentTime - 0.05) {
            this.triggerVoice(
              ctx,
              Math.max(when, ctx.currentTime),
              ev.durationSec,
              ev.freq,
              ev.gain,
              track.timbre,
              ev.isBass,
              ev.cycle
            );
          }
        }
      }
      this.scheduledUpToSec = windowEnd;
    }
  };

  private handleTrackEnded(): void {
    if (this.repeatMode === "loop-one") {
      this.playTrackAt(this.currentIndex, 0);
      return;
    }

    if (this.shuffle) {
      const next = this.tracks.length > 1
        ? (this.currentIndex + 1 + Math.floor(Math.random() * (this.tracks.length - 1))) % this.tracks.length
        : 0;
      this.playTrackAt(next, 0);
      return;
    }

    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= this.tracks.length) {
      if (this.repeatMode === "session") {
        this.pause();
        this.trackPausedOffsetSec = 0;
        this.currentIndex = 0;
        this.prepareTimeline(this.tracks[0]);
        this.emit();
        return;
      }
      this.playTrackAt(0, 0);
      return;
    }

    this.playTrackAt(nextIdx, 0);
  }

  private startLoops(): void {
    this.stopLoops();
    this.schedulerTimer = window.setInterval(this.scheduleAhead, 80);
    this.uiTimer = window.setInterval(() => this.emit(), 500);
  }

  private stopLoops(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.uiTimer !== null) {
      window.clearInterval(this.uiTimer);
      this.uiTimer = null;
    }
  }

  play(): void {
    const ctx = this.ensureAudioContext();
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.trackStartCtxTime = ctx.currentTime - this.trackPausedOffsetSec;
    this.scheduledUpToSec = this.trackPausedOffsetSec;
    this.scheduleAhead();
    this.startLoops();
    this.emit();
  }

  pause(): void {
    if (!this.isPlaying) return;
    if (this.ctx) {
      this.trackPausedOffsetSec = Math.max(0, this.ctx.currentTime - this.trackStartCtxTime);
    }
    this.isPlaying = false;
    this.stopLoops();
    this.emit();
  }

  togglePlay(): void {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  playTrackAt(index: number, offsetSec = 0): void {
    const safeIdx = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    this.currentIndex = safeIdx;
    this.trackPausedOffsetSec = Math.max(0, Math.min(offsetSec, this.tracks[safeIdx].durationSec));
    this.prepareTimeline(this.tracks[safeIdx]);
    this.persist();

    if (this.isPlaying) {
      const ctx = this.ensureAudioContext();
      this.trackStartCtxTime = ctx.currentTime - this.trackPausedOffsetSec;
      this.scheduledUpToSec = this.trackPausedOffsetSec;
      this.scheduleAhead();
    } else {
      this.play();
    }
    this.emit();
  }

  next(): void {
    if (this.shuffle && this.tracks.length > 1) {
      const next = (this.currentIndex + 1 + Math.floor(Math.random() * (this.tracks.length - 1))) % this.tracks.length;
      this.playTrackAt(next, 0);
      return;
    }
    this.playTrackAt(this.currentIndex + 1, 0);
  }

  prev(): void {
    const elapsed = this.getTrackElapsedSec();
    if (elapsed > 4) {
      this.playTrackAt(this.currentIndex, 0);
      return;
    }
    this.playTrackAt(this.currentIndex - 1, 0);
  }

  seekTrack(seconds: number): void {
    const track = this.tracks[this.currentIndex];
    const clamped = Math.max(0, Math.min(seconds, track.durationSec - 0.5));
    this.trackPausedOffsetSec = clamped;
    this.scheduledUpToSec = clamped;
    if (this.isPlaying && this.ctx) {
      this.trackStartCtxTime = this.ctx.currentTime - clamped;
      this.scheduleAhead();
    }
    this.emit();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.volume > 0 && this.muted) this.muted = false;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    this.persist();
    this.emit();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    this.persist();
    this.emit();
  }

  toggleShuffle(): void {
    this.shuffle = !this.shuffle;
    this.persist();
    this.emit();
  }

  cycleRepeatMode(): void {
    const order: RepeatMode[] = ["loop-all", "session", "loop-one"];
    const next = order[(order.indexOf(this.repeatMode) + 1) % order.length];
    this.repeatMode = next;
    this.persist();
    this.emit();
  }

  setDucked(ducked: boolean): void {
    this.isDucked = ducked;
    if (this.duckGain && this.ctx) {
      this.duckGain.gain.setTargetAtTime(ducked ? 0.22 : 1.0, this.ctx.currentTime, ducked ? 0.15 : 0.4);
    }
  }

  private getTrackElapsedSec(): number {
    const track = this.tracks[this.currentIndex];
    if (this.isPlaying && this.ctx) {
      return Math.min(track.durationSec, Math.max(0, this.ctx.currentTime - this.trackStartCtxTime));
    }
    return Math.min(track.durationSec, this.trackPausedOffsetSec);
  }

  private getSessionElapsedSec(trackElapsed: number): number {
    let total = 0;
    for (let i = 0; i < this.currentIndex; i++) {
      total += this.tracks[i].durationSec;
    }
    return Math.min(TARGET_PLAYLIST_SECONDS, total + trackElapsed);
  }

  getState(): MusicPlayerState {
    const trackElapsedSec = this.getTrackElapsedSec();
    return {
      isPlaying: this.isPlaying,
      currentIndex: this.currentIndex,
      trackElapsedSec,
      sessionElapsedSec: this.getSessionElapsedSec(trackElapsedSec),
      totalSessionSec: TARGET_PLAYLIST_SECONDS,
      volume: this.volume,
      muted: this.muted,
      shuffle: this.shuffle,
      repeatMode: this.repeatMode,
      tracks: this.tracks,
      currentTrack: this.tracks[this.currentIndex],
    };
  }

  subscribe(listener: (state: MusicPlayerState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const fn of this.listeners) fn(snapshot);
  }

  private persist(): void {
    savePrefs({
      volume: this.volume,
      muted: this.muted,
      shuffle: this.shuffle,
      repeatMode: this.repeatMode,
      currentIndex: this.currentIndex,
    });
  }
}

export const christmasMusic = new ChristmasMusicEngine();
