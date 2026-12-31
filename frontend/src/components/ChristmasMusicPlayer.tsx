import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { christmasMusic, type MusicPlayerState, type RepeatMode } from "../audio/christmasMusicEngine";
import { formatDurationHms, formatDurationMs, PLAYLIST_PRESETS } from "../audio/christmasSongs";
import { handleGlowPointerMove, spawnNeonRipple } from "../utils/interactiveEffects";

const REPEAT_LABELS: Record<RepeatMode, string> = {
  "loop-all": "Lặp toàn bộ danh sách",
  session: "Phát hết 1 lượt danh sách",
  "loop-one": "Lặp lại bài hiện tại",
};

export function ChristmasMusicPlayer() {
  const reduced = useReducedMotion();
  const [state, setState] = useState<MusicPlayerState>(() => christmasMusic.getState());
  const [expanded, setExpanded] = useState(false);
  const [minimized, setMinimized] = useState(true);
  const [showPlaylist, setShowPlaylist] = useState(false);

  useEffect(() => {
    return christmasMusic.subscribe(setState);
  }, []);

  // Trình duyệt chặn tự phát âm thanh khi chưa có tương tác; tự động phát ngay ở lần click/nhấn phím đầu tiên
  useEffect(() => {
    const startOnInteraction = () => {
      if (!christmasMusic.getState().isPlaying) {
        christmasMusic.play();
      }
      window.removeEventListener("pointerdown", startOnInteraction);
      window.removeEventListener("keydown", startOnInteraction);
    };
    window.addEventListener("pointerdown", startOnInteraction, { passive: true });
    window.addEventListener("keydown", startOnInteraction, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", startOnInteraction);
      window.removeEventListener("keydown", startOnInteraction);
    };
  }, []);

  const {
    isPlaying,
    playlistId,
    currentIndex,
    trackElapsedSec,
    sessionElapsedSec,
    totalSessionSec,
    volume,
    muted,
    shuffle,
    repeatMode,
    tracks,
    currentTrack,
  } = state;

  const activePreset = PLAYLIST_PRESETS.find((p) => p.id === playlistId) ?? PLAYLIST_PRESETS[0];
  const trackMax = Math.max(1, currentTrack.durationSec);
  const trackPct = Math.min(100, Math.max(0, (trackElapsedSec / trackMax) * 100));
  const sessionPct = totalSessionSec > 0 ? Math.min(100, (sessionElapsedSec / totalSessionSec) * 100) : 0;
  const volumePct = muted ? 0 : Math.round(volume * 100);

  return (
    <aside
      aria-label="Trình phát nhạc Giáng Sinh nền học tập"
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 max-w-[calc(100vw-2rem)]"
    >
      <AnimatePresence mode="wait" initial={false}>
        {minimized ? (
          <motion.div
            key="compact-player"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            transition={reduced ? { duration: 0 } : { duration: 0.18 }}
            className="xmas-glass-panel rounded-full p-1.5 flex items-center gap-1 shadow-lg"
          >
            <button
              type="button"
              onClick={(e) => {
                spawnNeonRipple(e);
                christmasMusic.togglePlay();
              }}
              aria-label={isPlaying ? "Tạm dừng nhạc Giáng Sinh" : "Phát nhạc Giáng Sinh"}
              title={isPlaying ? "Tạm dừng" : "Phát nhạc Giáng Sinh"}
              className="ripple-host w-10 h-10 rounded-full bg-gradient-to-br from-light-primary-container to-light-primary dark:from-dark-primary-container dark:to-dark-primary text-white dark:text-dark-on-primary flex items-center justify-center neon-mint-glow active:scale-95 transition-all duration-200 shrink-0"
            >
              <span
                className="material-symbols-outlined text-xl"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                {isPlaying ? "pause" : "music_note"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              aria-label="Mở thanh phát nhạc"
              title="Mở thanh phát nhạc"
              className="w-7 h-7 rounded-full hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                chevron_left
              </span>
            </button>
          </motion.div>
        ) : !expanded ? (
          <motion.div
            key="mini-player"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
            transition={reduced ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onPointerMove={handleGlowPointerMove}
            className="glow-surface xmas-glass-panel rounded-full px-3.5 py-2.5 flex items-center gap-3 max-w-full"
          >
            {/* Play / Pause Button with Neon Glow & Rotating Snowflake */}
            <button
              type="button"
              onClick={(e) => {
                spawnNeonRipple(e);
                christmasMusic.togglePlay();
              }}
              aria-label={isPlaying ? "Tạm dừng nhạc Giáng Sinh" : "Phát nhạc Giáng Sinh"}
              title={isPlaying ? "Tạm dừng" : "Phát nhạc Giáng Sinh"}
              className="ripple-host relative z-10 w-11 h-11 rounded-full bg-gradient-to-br from-light-primary-container to-light-primary dark:from-dark-primary-container dark:to-dark-primary text-white dark:text-dark-on-primary flex items-center justify-center neon-mint-glow active:scale-95 transition-all duration-200 shrink-0"
            >
              <span
                className="material-symbols-outlined text-2xl"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                {isPlaying ? "pause" : "play_arrow"}
              </span>
              <span
                aria-hidden="true"
                className={`material-symbols-outlined absolute -top-1 -right-1 text-[13px] text-light-tertiary dark:text-dark-tertiary bg-light-surface-container-lowest dark:bg-dark-surface-container rounded-full p-0.5 border border-light-tertiary/30 dark:border-dark-tertiary/30 ${
                  isPlaying ? "animate-spin-slow" : ""
                }`}
              >
                ac_unit
              </span>
            </button>

            {/* Track Info & Breathing Wave */}
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-expanded={false}
              title="Mở trình phát nhạc Giáng Sinh"
              className="relative z-10 min-w-0 pr-1 text-left focus:outline-none"
            >
              <div className="flex items-center gap-2">
                <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface truncate max-w-[140px] sm:max-w-[175px]">
                  {currentTrack.title}
                </p>
                {isPlaying && (
                  <span aria-hidden="true" className="flex items-end gap-0.5 h-3.5 shrink-0">
                    <span className="w-0.5 h-full bg-light-primary dark:bg-dark-primary rounded-full wave-bar-1" />
                    <span className="w-0.5 h-full bg-light-primary-container dark:bg-dark-primary-container rounded-full wave-bar-2" />
                    <span className="w-0.5 h-full bg-light-tertiary dark:bg-dark-tertiary rounded-full wave-bar-3" />
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant text-xs">
                <span className="truncate max-w-[85px] sm:max-w-[110px]">{currentTrack.artist}</span>
                <span className="opacity-40">•</span>
                <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary tabular-nums shrink-0">
                  {formatDurationMs(trackElapsedSec)} / {formatDurationMs(currentTrack.durationSec)}
                </span>
              </div>
            </button>

            {/* Mini Controls: Next, Mute, Expand */}
            <div className="relative z-10 flex items-center gap-1 border-l border-light-outline-variant/60 dark:border-dark-outline-variant/60 pl-2 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  christmasMusic.next();
                }}
                aria-label="Bài tiếp theo"
                title="Bài tiếp theo"
                className="ripple-host w-8 h-8 rounded-full hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  skip_next
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  christmasMusic.toggleMute();
                }}
                aria-label={muted || volume === 0 ? "Bật tiếng" : "Tắt tiếng"}
                title={muted || volume === 0 ? "Bật tiếng" : "Tắt tiếng"}
                className="ripple-host w-8 h-8 rounded-full hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  {muted || volume === 0 ? "volume_off" : "volume_up"}
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  setExpanded(true);
                }}
                aria-label="Mở rộng khung phát nhạc"
                title="Mở rộng khung phát nhạc"
                className="ripple-host w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant/60 hover:border-light-primary dark:hover:border-dark-primary flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary transition-all"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  open_in_full
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="Thu gọn trình phát nhạc"
                title="Thu gọn"
                className="w-8 h-8 rounded-full hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  close_fullscreen
                </span>
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="expanded-player"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
            transition={reduced ? { duration: 0 } : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onPointerMove={handleGlowPointerMove}
            className="glow-surface xmas-glass-panel rounded-xl w-[400px] max-w-[calc(100vw-2rem)] p-5 relative overflow-hidden"
          >
            {/* Subtle Snowflake Watermark */}
            <span
              aria-hidden="true"
              className="material-symbols-outlined absolute -top-3 -right-3 text-7xl text-light-on-surface/5 dark:text-dark-on-surface/5 pointer-events-none select-none"
            >
              ac_unit
            </span>

            {/* Header: Playlist Title, Description & Actions */}
            <div className="flex items-start justify-between gap-3 mb-4 relative z-10">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                    {activePreset.label}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm tabular-nums">
                    {tracks.length} bài hát
                  </span>
                </div>
                <p className="font-body text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  {activePreset.description}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnNeonRipple(e);
                    setShowPlaylist((v) => !v);
                  }}
                  aria-pressed={showPlaylist}
                  aria-label="Bật hoặc tắt Danh sách bài hát"
                  title="Danh sách bài hát"
                  className={`ripple-host w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                    showPlaylist
                      ? "bg-light-primary/15 dark:bg-dark-primary/15 border-light-primary/45 dark:border-dark-primary/45 text-light-primary dark:text-dark-primary"
                      : "bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary"
                  }`}
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    queue_music
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Thu gọn trình phát nhạc"
                  title="Thu gọn"
                  className="w-8 h-8 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface flex items-center justify-center transition-colors"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    close_fullscreen
                  </span>
                </button>
              </div>
            </div>

            {/* Quick-Switch 2 Playlists */}
            <div
              className="grid grid-cols-2 gap-2 mb-4 relative z-10"
              role="group"
              aria-label="Chọn danh sách nhạc Giáng Sinh"
            >
              {PLAYLIST_PRESETS.map((preset) => {
                const active = playlistId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={(e) => {
                      spawnNeonRipple(e);
                      christmasMusic.setPlaylist(preset.id);
                    }}
                    className={`ripple-host px-3 py-2 rounded-full border text-left transition-all ${
                      active
                        ? "bg-light-primary/15 dark:bg-dark-primary/15 border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary neon-mint-glow"
                        : "bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    }`}
                  >
                    <div className="font-label text-label-sm truncate">{preset.label}</div>
                    <div className="text-[11px] opacity-80 truncate">{preset.description}</div>
                  </button>
                );
              })}
            </div>

            {/* Now Playing Info */}
            <div className="bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-xl p-3.5 mb-4 relative z-10">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  Bài {currentIndex + 1} / {tracks.length}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-tertiary/15 dark:bg-dark-tertiary/15 border border-light-tertiary/35 dark:border-dark-tertiary/35 text-light-tertiary dark:text-dark-tertiary font-label text-label-sm starlight-glow">
                  <span className="material-symbols-outlined text-xs" aria-hidden="true">
                    lyrics
                  </span>
                  <span>Có lời</span>
                </span>
              </div>

              <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface truncate">
                {currentTrack.title}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {currentTrack.artist}
              </p>

              {/* Audio Scrubber with Neon Gradient */}
              <div className="mt-3.5">
                <div className="relative h-2 flex items-center">
                  <div className="h-1.5 w-full rounded-full bg-light-on-surface/15 dark:bg-dark-on-surface/15 overflow-visible pointer-events-none">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-light-primary-container via-light-primary to-light-tertiary dark:from-dark-primary-container dark:via-dark-primary dark:to-dark-tertiary relative"
                      style={{ width: `${trackPct}%` }}
                    >
                      <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-3 h-3 rounded-full bg-light-tertiary dark:bg-dark-tertiary shadow-[0_0_10px_rgba(235,194,85,0.8)]" />
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={trackMax}
                    step={1}
                    value={Math.floor(trackElapsedSec)}
                    onChange={(e) => christmasMusic.seekTrack(Number(e.target.value))}
                    aria-label="Tiến độ bài hát hiện tại"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between mt-1.5 font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  <span>{formatDurationMs(trackElapsedSec)}</span>
                  <span>{formatDurationMs(currentTrack.durationSec)}</span>
                </div>
              </div>
            </div>

            {/* Full Playback Controls */}
            <div className="flex items-center justify-between px-2 mb-4 relative z-10">
              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  christmasMusic.toggleShuffle();
                }}
                aria-pressed={shuffle}
                aria-label="Phát ngẫu nhiên"
                title="Phát ngẫu nhiên"
                className={`ripple-host w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                  shuffle
                    ? "bg-light-primary/15 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary"
                    : "hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary"
                }`}
              >
                <span className="material-symbols-outlined text-xl" aria-hidden="true">
                  shuffle
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  christmasMusic.prev();
                }}
                aria-label="Bài trước"
                title="Bài trước"
                className="ripple-host w-9 h-9 rounded-full hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary transition-colors"
              >
                <span className="material-symbols-outlined text-2xl" aria-hidden="true">
                  skip_previous
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  christmasMusic.togglePlay();
                }}
                aria-label={isPlaying ? "Tạm dừng" : "Phát nhạc"}
                className="ripple-host w-12 h-12 rounded-full bg-gradient-to-br from-light-primary-container to-light-primary dark:from-dark-primary-container dark:to-dark-primary text-white dark:text-dark-on-primary flex items-center justify-center neon-mint-glow active:scale-95 transition-all"
              >
                <span
                  className="material-symbols-outlined text-3xl"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  {isPlaying ? "pause" : "play_arrow"}
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  christmasMusic.next();
                }}
                aria-label="Bài tiếp theo"
                title="Bài tiếp theo"
                className="ripple-host w-9 h-9 rounded-full hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary transition-colors"
              >
                <span className="material-symbols-outlined text-2xl" aria-hidden="true">
                  skip_next
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  christmasMusic.cycleRepeatMode();
                }}
                aria-label={REPEAT_LABELS[repeatMode]}
                title={REPEAT_LABELS[repeatMode]}
                className={`ripple-host w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                  repeatMode !== "session"
                    ? "bg-light-primary/15 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary"
                    : "hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                <span className="material-symbols-outlined text-xl" aria-hidden="true">
                  {repeatMode === "loop-one" ? "repeat_one" : "repeat"}
                </span>
              </button>
            </div>

            {/* Volume Slider & Playlist Progress */}
            <div className="space-y-2.5 mb-2 relative z-10">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => christmasMusic.toggleMute()}
                  aria-label={muted || volume === 0 ? "Bật tiếng" : "Tắt tiếng"}
                  className="text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    {muted || volume === 0 ? "volume_off" : "volume_up"}
                  </span>
                </button>
                <div className="flex-1 relative h-3 flex items-center">
                  <div className="w-full h-1.5 rounded-full bg-light-on-surface/15 dark:bg-dark-on-surface/15 pointer-events-none">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-light-primary-container to-light-primary dark:from-dark-primary-container dark:to-dark-primary relative"
                      style={{ width: `${volumePct}%` }}
                    >
                      <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary shadow-[0_0_8px_rgba(164,243,202,0.8)]" />
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={volumePct}
                    onChange={(e) => christmasMusic.setVolume(Number(e.target.value) / 100)}
                    aria-label="Âm lượng nhạc nền"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <span className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant w-9 text-right tabular-nums">
                  {volumePct}%
                </span>
              </div>

              <div
                className="flex items-center justify-between text-light-on-surface-variant dark:text-dark-on-surface-variant pt-1"
                title="Tiến độ toàn bộ danh sách phát"
              >
                <span className="font-label text-label-sm">Tiến độ danh sách</span>
                <span className="font-mono text-[12px] text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {formatDurationHms(sessionElapsedSec)} / {formatDurationHms(totalSessionSec)}
                </span>
              </div>
              <div className="h-1 w-full rounded-full bg-light-on-surface/10 dark:bg-dark-on-surface/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-light-tertiary dark:bg-dark-tertiary transition-all duration-300"
                  style={{ width: `${sessionPct}%` }}
                />
              </div>
            </div>

            {/* Toggleable Playlist */}
            <AnimatePresence initial={false}>
              {showPlaylist && (
                <motion.div
                  key="playlist-drawer"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={reduced ? { duration: 0 } : { duration: 0.22 }}
                  style={{ overflow: "hidden" }}
                  className="border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 pt-3 mt-3 relative z-10"
                >
                  <div
                    role="list"
                    aria-label="Danh sách phát Giáng Sinh có lời"
                    className="max-h-40 overflow-y-auto playlist-scroll pr-1 space-y-1.5"
                  >
                    {tracks.map((track, idx) => {
                      const active = idx === currentIndex;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          role="listitem"
                          onClick={() => christmasMusic.playTrackAt(idx, 0)}
                          className={`w-full text-left flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border transition-colors ${
                            active
                              ? "bg-light-primary/15 dark:bg-dark-primary/15 border-light-primary/60 dark:border-dark-primary/60 neon-mint-glow"
                              : "hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high border-transparent"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {active && isPlaying ? (
                              <div className="flex items-end gap-0.5 h-3.5 w-4 justify-center shrink-0">
                                <span className="w-0.5 h-full bg-light-primary dark:bg-dark-primary rounded-full wave-bar-1" />
                                <span className="w-0.5 h-full bg-light-primary-container dark:bg-dark-primary-container rounded-full wave-bar-2" />
                                <span className="w-0.5 h-full bg-light-tertiary dark:bg-dark-tertiary rounded-full wave-bar-3" />
                              </div>
                            ) : (
                              <span className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant w-4 text-center shrink-0 tabular-nums">
                                {idx + 1}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p
                                className={`truncate ${
                                  active
                                    ? "font-label text-label-lg text-light-primary dark:text-dark-primary"
                                    : "font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                                }`}
                              >
                                {track.title}
                              </p>
                              <p className="font-body text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                                {track.artist}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`font-mono text-[12px] tabular-nums shrink-0 ${
                              active
                                ? "text-light-primary dark:text-dark-primary"
                                : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                            }`}
                          >
                            {formatDurationMs(track.durationSec)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
