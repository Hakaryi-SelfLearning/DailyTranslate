import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ListMusic,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Snowflake,
  Volume2,
  VolumeX,
} from "lucide-react";
import { christmasMusic, type MusicPlayerState, type RepeatMode } from "../audio/christmasMusicEngine";
import { formatDurationHms, formatDurationMs, PLAYLIST_PRESETS } from "../audio/christmasSongs";

const REPEAT_LABELS: Record<RepeatMode, string> = {
  "loop-all": "Lặp toàn bộ danh sách",
  session: "Phát hết 1 lượt danh sách",
  "loop-one": "Lặp lại bài hiện tại",
};

export function ChristmasMusicPlayer() {
  const [state, setState] = useState<MusicPlayerState>(() => christmasMusic.getState());
  const [expanded, setExpanded] = useState(false);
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
  const sessionPct = totalSessionSec > 0 ? Math.min(100, (sessionElapsedSec / totalSessionSec) * 100) : 0;

  return (
    <aside
      className={`xmas-player ${expanded ? "xmas-player--expanded" : "xmas-player--mini"}`}
      aria-label="Trình phát nhạc Giáng Sinh có lời"
    >
      {!expanded ? (
        <div className="xmas-mini-bar">
          <button
            type="button"
            className="xmas-play-btn"
            onClick={() => christmasMusic.togglePlay()}
            aria-label={isPlaying ? "Tạm dừng nhạc Giáng Sinh" : "Phát nhạc Giáng Sinh"}
            title={isPlaying ? "Tạm dừng" : "Phát nhạc Giáng Sinh có lời"}
          >
            {isPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="xmas-mini-info"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            title="Mở trình phát nhạc Giáng Sinh"
          >
            <div className="xmas-mini-title-row">
              <Snowflake size={13} className={isPlaying ? "xmas-spin" : ""} aria-hidden="true" />
              <span className="xmas-mini-title">{currentTrack.title}</span>
            </div>
            <div className="xmas-mini-sub">
              <span>{currentTrack.artist}</span>
              <span>•</span>
              <span className="xmas-tabular">
                {formatDurationMs(trackElapsedSec)} / {formatDurationMs(currentTrack.durationSec)}
              </span>
            </div>
          </button>

          <button
            type="button"
            className="xmas-icon-btn"
            onClick={() => christmasMusic.next()}
            aria-label="Bài tiếp theo"
            title="Bài tiếp theo"
          >
            <SkipForward size={15} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="xmas-icon-btn"
            onClick={() => christmasMusic.toggleMute()}
            aria-label={muted || volume === 0 ? "Bật tiếng" : "Tắt tiếng"}
            title={muted || volume === 0 ? "Bật tiếng" : "Tắt tiếng"}
          >
            {muted || volume === 0 ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="xmas-icon-btn"
            onClick={() => setExpanded(true)}
            aria-label="Mở rộng trình phát nhạc"
            title="Mở rộng"
          >
            <ChevronUp size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="xmas-panel">
          <div className="xmas-panel-header">
            <div className="xmas-brand">
              <span className="xmas-badge-icon" aria-hidden="true">
                <Snowflake size={15} className={isPlaying ? "xmas-spin" : ""} />
              </span>
              <div>
                <div className="xmas-panel-title">{activePreset.label}</div>
                <div className="xmas-panel-sub">
                  {tracks.length} bài hát • {activePreset.description}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button
                type="button"
                className={`xmas-icon-btn ${showPlaylist ? "xmas-icon-btn--active" : ""}`}
                onClick={() => setShowPlaylist((v) => !v)}
                aria-pressed={showPlaylist}
                aria-label="Danh sách bài hát"
                title="Xem danh sách phát"
              >
                <ListMusic size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="xmas-icon-btn"
                onClick={() => setExpanded(false)}
                aria-label="Thu gọn trình phát nhạc"
                title="Thu gọn"
              >
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="xmas-playlist-switcher" role="group" aria-label="Chọn playlist nhạc Giáng Sinh">
            {PLAYLIST_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`xmas-preset-pill ${playlistId === preset.id ? "xmas-preset-pill--active" : ""}`}
                onClick={() => christmasMusic.setPlaylist(preset.id)}
              >
                <span>{preset.id === "upbeat" ? "🎉" : "❄️"}</span>
                <span>{preset.label}</span>
              </button>
            ))}
          </div>

          <div className="xmas-now-playing">
            <div className="xmas-chapter-row">
              <span className="xmas-chapter">
                Bài {currentIndex + 1} / {tracks.length}
              </span>
              <span className="xmas-timbre-pill">Có lời</span>
            </div>
            <div className="xmas-track-title">
              <Music size={15} aria-hidden="true" />
              <span>{currentTrack.title}</span>
            </div>
            <div className="xmas-track-sub">{currentTrack.artist}</div>
          </div>

          <div className="xmas-progress-block">
            <input
              type="range"
              className="xmas-range"
              min={0}
              max={Math.max(1, currentTrack.durationSec)}
              step={1}
              value={Math.floor(trackElapsedSec)}
              onChange={(e) => christmasMusic.seekTrack(Number(e.target.value))}
              aria-label="Tiến độ bài hát hiện tại"
            />
            <div className="xmas-time-row xmas-tabular">
              <span>{formatDurationMs(trackElapsedSec)}</span>
              <span>{formatDurationMs(currentTrack.durationSec)}</span>
            </div>
          </div>

          <div className="xmas-controls">
            <button
              type="button"
              className={`xmas-icon-btn ${shuffle ? "xmas-icon-btn--active" : ""}`}
              onClick={() => christmasMusic.toggleShuffle()}
              aria-pressed={shuffle}
              aria-label="Phát ngẫu nhiên"
              title="Phát ngẫu nhiên"
            >
              <Shuffle size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="xmas-icon-btn"
              onClick={() => christmasMusic.prev()}
              aria-label="Bài trước"
              title="Bài trước"
            >
              <SkipBack size={17} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="xmas-play-btn xmas-play-btn--lg"
              onClick={() => christmasMusic.togglePlay()}
              aria-label={isPlaying ? "Tạm dừng" : "Phát nhạc"}
            >
              {isPlaying ? <Pause size={19} aria-hidden="true" /> : <Play size={19} aria-hidden="true" />}
            </button>

            <button
              type="button"
              className="xmas-icon-btn"
              onClick={() => christmasMusic.next()}
              aria-label="Bài tiếp theo"
              title="Bài tiếp theo"
            >
              <SkipForward size={17} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`xmas-icon-btn ${repeatMode !== "session" ? "xmas-icon-btn--active" : ""}`}
              onClick={() => christmasMusic.cycleRepeatMode()}
              aria-label={REPEAT_LABELS[repeatMode]}
              title={REPEAT_LABELS[repeatMode]}
            >
              {repeatMode === "loop-one" ? (
                <Repeat1 size={15} aria-hidden="true" />
              ) : (
                <Repeat size={15} aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="xmas-volume-row">
            <button
              type="button"
              className="xmas-icon-btn"
              onClick={() => christmasMusic.toggleMute()}
              aria-label={muted || volume === 0 ? "Bật tiếng" : "Tắt tiếng"}
            >
              {muted || volume === 0 ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
            </button>
            <input
              type="range"
              className="xmas-range"
              min={0}
              max={100}
              step={1}
              value={muted ? 0 : Math.round(volume * 100)}
              onChange={(e) => christmasMusic.setVolume(Number(e.target.value) / 100)}
              aria-label="Âm lượng nhạc nền"
            />
            <span className="xmas-vol-pct xmas-tabular">
              {muted ? "0%" : `${Math.round(volume * 100)}%`}
            </span>
          </div>

          <div className="xmas-session-bar" title="Tiến độ toàn bộ danh sách phát">
            <div className="xmas-session-label xmas-tabular">
              <span>Tiến độ danh sách</span>
              <span>
                {formatDurationHms(sessionElapsedSec)} / {formatDurationHms(totalSessionSec)}
              </span>
            </div>
            <div className="xmas-session-track" aria-hidden="true">
              <div className="xmas-session-fill" style={{ width: `${sessionPct}%` }} />
            </div>
          </div>

          {showPlaylist && (
            <div className="xmas-playlist" role="list" aria-label="Danh sách phát Giáng Sinh có lời">
              {tracks.map((track, idx) => {
                const active = idx === currentIndex;
                return (
                  <button
                    key={track.id}
                    type="button"
                    role="listitem"
                    className={`xmas-playlist-item ${active ? "xmas-playlist-item--active" : ""}`}
                    onClick={() => christmasMusic.playTrackAt(idx, 0)}
                  >
                    <span className="xmas-playlist-idx xmas-tabular">{idx + 1}</span>
                    <span className="xmas-playlist-meta">
                      <span className="xmas-playlist-name">{track.title}</span>
                      <span className="xmas-playlist-desc">{track.artist}</span>
                    </span>
                    <span className="xmas-playlist-dur xmas-tabular">{formatDurationMs(track.durationSec)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
