import {
  getSongsForPlaylist,
  type ChristmasSong,
  type PlaylistPresetId,
} from "./christmasSongs";

export type RepeatMode = "session" | "loop-all" | "loop-one";

export interface MusicPlayerState {
  isPlaying: boolean;
  playlistId: PlaylistPresetId;
  currentIndex: number;
  trackElapsedSec: number;
  sessionElapsedSec: number;
  totalSessionSec: number;
  volume: number; // 0..1
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  tracks: ChristmasSong[];
  currentTrack: ChristmasSong;
}

const STORAGE_KEY = "dailytranslate_christmas_music_v3";

interface SavedPrefs {
  playlistId?: PlaylistPresetId;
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

class ChristmasMusicEngine {
  private playlistId: PlaylistPresetId = "upbeat";
  private tracks: ChristmasSong[] = getSongsForPlaylist("upbeat");
  private readonly listeners = new Set<(state: MusicPlayerState) => void>();
  private audio: HTMLAudioElement | null = null;

  private isPlaying = false;
  private currentIndex = 0;
  private trackElapsedSec = 0;
  private volume = 0.35;
  private muted = false;
  private shuffle = false;
  private repeatMode: RepeatMode = "loop-all";
  private isDucked = false;

  constructor() {
    const prefs = loadPrefs();
    if (prefs.playlistId === "upbeat" || prefs.playlistId === "ballad") {
      this.playlistId = prefs.playlistId;
      this.tracks = getSongsForPlaylist(this.playlistId);
    }
    if (typeof prefs.volume === "number" && prefs.volume >= 0 && prefs.volume <= 1) {
      this.volume = prefs.volume;
    }
    if (typeof prefs.muted === "boolean") this.muted = prefs.muted;
    if (typeof prefs.shuffle === "boolean") this.shuffle = prefs.shuffle;
    if (
      prefs.repeatMode === "session" ||
      prefs.repeatMode === "loop-all" ||
      prefs.repeatMode === "loop-one"
    ) {
      this.repeatMode = prefs.repeatMode;
    }
    if (
      typeof prefs.currentIndex === "number" &&
      prefs.currentIndex >= 0 &&
      prefs.currentIndex < this.tracks.length
    ) {
      this.currentIndex = prefs.currentIndex;
    }

    if (typeof window !== "undefined" && typeof Audio !== "undefined") {
      this.initAudio();
    }
  }

  private initAudio(): void {
    const audio = new Audio();
    audio.preload = "metadata";
    audio.src = this.tracks[this.currentIndex].src;
    this.audio = audio;
    this.applyVolume();

    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.tracks[this.currentIndex] = {
          ...this.tracks[this.currentIndex],
          durationSec: Math.round(audio.duration),
        };
        this.emit();
      }
    });

    audio.addEventListener("timeupdate", () => {
      this.trackElapsedSec = audio.currentTime || 0;
      this.emit();
    });

    audio.addEventListener("ended", () => {
      this.handleTrackEnded();
    });

    audio.addEventListener("pause", () => {
      if (this.isPlaying && !audio.ended) {
        this.isPlaying = false;
        this.emit();
      }
    });

    audio.addEventListener("play", () => {
      if (!this.isPlaying) {
        this.isPlaying = true;
        this.emit();
      }
    });
  }

  private applyVolume(): void {
    if (!this.audio) return;
    if (this.muted) {
      this.audio.volume = 0;
      return;
    }
    const effective = this.isDucked ? this.volume * 0.22 : this.volume;
    this.audio.volume = Math.max(0, Math.min(1, effective));
  }

  private handleTrackEnded(): void {
    if (this.repeatMode === "loop-one") {
      this.playTrackAt(this.currentIndex, 0);
      return;
    }

    if (this.shuffle && this.tracks.length > 1) {
      const nextIdx =
        (this.currentIndex + 1 + Math.floor(Math.random() * (this.tracks.length - 1))) %
        this.tracks.length;
      this.playTrackAt(nextIdx, 0);
      return;
    }

    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= this.tracks.length) {
      if (this.repeatMode === "loop-all") {
        this.playTrackAt(0, 0);
      } else {
        this.isPlaying = false;
        this.trackElapsedSec = 0;
        if (this.audio) {
          this.audio.currentTime = 0;
        }
        this.emit();
      }
      return;
    }

    this.playTrackAt(nextIdx, 0);
  }

  play(): void {
    if (!this.audio) return;
    const targetSrc = this.tracks[this.currentIndex].src;
    if (!this.audio.src.endsWith(targetSrc)) {
      this.audio.src = targetSrc;
    }
    this.applyVolume();
    this.audio
      .play()
      .then(() => {
        this.isPlaying = true;
        this.emit();
      })
      .catch(() => {
        this.isPlaying = false;
        this.emit();
      });
  }

  pause(): void {
    if (!this.audio) return;
    this.audio.pause();
    this.isPlaying = false;
    this.emit();
  }

  togglePlay(): void {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  playTrackAt(index: number, offsetSec = 0): void {
    const safeIdx = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const changed = safeIdx !== this.currentIndex;
    this.currentIndex = safeIdx;
    this.trackElapsedSec = Math.max(0, Math.min(offsetSec, this.tracks[safeIdx].durationSec));
    this.persist();

    if (this.audio) {
      if (changed || !this.audio.src.endsWith(this.tracks[safeIdx].src)) {
        this.audio.src = this.tracks[safeIdx].src;
      }
      this.audio.currentTime = this.trackElapsedSec;
      this.applyVolume();
      this.audio
        .play()
        .then(() => {
          this.isPlaying = true;
          this.emit();
        })
        .catch(() => {
          this.isPlaying = false;
          this.emit();
        });
    } else {
      this.emit();
    }
  }

  setPlaylist(preset: PlaylistPresetId): void {
    if (this.playlistId === preset) return;
    const wasPlaying = this.isPlaying;
    this.playlistId = preset;
    this.tracks = getSongsForPlaylist(preset);
    this.currentIndex = 0;
    this.trackElapsedSec = 0;
    this.persist();

    if (this.audio) {
      this.audio.src = this.tracks[0].src;
      this.audio.currentTime = 0;
      this.applyVolume();
      if (wasPlaying) {
        this.audio
          .play()
          .then(() => {
            this.isPlaying = true;
            this.emit();
          })
          .catch(() => {
            this.isPlaying = false;
            this.emit();
          });
        return;
      }
    }
    this.emit();
  }

  next(): void {
    if (this.shuffle && this.tracks.length > 1) {
      const next =
        (this.currentIndex + 1 + Math.floor(Math.random() * (this.tracks.length - 1))) %
        this.tracks.length;
      this.playTrackAt(next, 0);
      return;
    }
    this.playTrackAt(this.currentIndex + 1, 0);
  }

  prev(): void {
    if (this.trackElapsedSec > 4) {
      this.playTrackAt(this.currentIndex, 0);
      return;
    }
    this.playTrackAt(this.currentIndex - 1, 0);
  }

  seekTrack(seconds: number): void {
    const track = this.tracks[this.currentIndex];
    const clamped = Math.max(0, Math.min(seconds, Math.max(0, track.durationSec - 0.5)));
    this.trackElapsedSec = clamped;
    if (this.audio) {
      this.audio.currentTime = clamped;
    }
    this.emit();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.volume > 0 && this.muted) this.muted = false;
    this.applyVolume();
    this.persist();
    this.emit();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.applyVolume();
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
    this.applyVolume();
  }

  private getTotalSessionSec(): number {
    return this.tracks.reduce((sum, t) => sum + t.durationSec, 0);
  }

  private getSessionElapsedSec(): number {
    let total = 0;
    for (let i = 0; i < this.currentIndex; i++) {
      total += this.tracks[i].durationSec;
    }
    return Math.min(this.getTotalSessionSec(), total + this.trackElapsedSec);
  }

  getState(): MusicPlayerState {
    return {
      isPlaying: this.isPlaying,
      playlistId: this.playlistId,
      currentIndex: this.currentIndex,
      trackElapsedSec: this.trackElapsedSec,
      sessionElapsedSec: this.getSessionElapsedSec(),
      totalSessionSec: this.getTotalSessionSec(),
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
      playlistId: this.playlistId,
      volume: this.volume,
      muted: this.muted,
      shuffle: this.shuffle,
      repeatMode: this.repeatMode,
      currentIndex: this.currentIndex,
    });
  }
}

export const christmasMusic = new ChristmasMusicEngine();
