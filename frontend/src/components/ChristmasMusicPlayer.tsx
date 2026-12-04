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
import { formatDurationHms, formatDurationMs, type InstrumentTimbre } from "../audio/christmasSongs";

const TIMBRE_LABELS: Record<InstrumentTimbre, string> = {
  celesta: "Chuông Celesta",
  piano: "Piano Ấm",
  musicbox: "Hộp Nhạc",
  strings: "Dàn Dây Êm",
  rhodes: "Rhodes Ấm",
};

const REPEAT_LABELS: Record<RepeatMode, string> = {
  "loop-all": "Lặp toàn bộ 3 tiếng",
  session: "Phát đủ 1 vòng 3 tiếng",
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

  const sessionPct = totalSessionSec > 0 ? Math.min(100, (sessionElapsedSec / totalSessionSec) * 100) : 0;

  return (
    <aside
      className={`xmas-player ${expanded ? "xmas-player--expanded" : "xmas-player--mini"}`}
      aria-label="Trình phát nhạc nền Giáng Sinh không lời 3 tiếng"
    >
      {!expanded ? (
        <div className="xmas-mini-bar">
          <button
            type="button"
            className="xmas-play-btn"
            onClick={() => christmasMusic.togglePlay()}
            aria-label={isPlaying ? "Tạm dừng nhạc Giáng Sinh" : "Phát nhạc nền Giáng Sinh"}
            title={isPlaying ? "Tạm dừng" : "Phát nhạc nền Giáng Sinh (3 tiếng)"}
          >
            {isPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="xmas-mini-info"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            title="Mở trình phát nhạc Giáng Sinh 3 tiếng"
          >
            <div className="xmas-mini-title-row">
              <Snowflake size={13} className={isPlaying ? "xmas-spin" : ""} aria-hidden="true" />
              <span className="xmas-mini-title">{currentTrack.song.title}</span>
            </div>
            <div className="xmas-mini-sub">
              <span>{isPlaying ? "Đang phát nền" : "Nhạc Giáng Sinh 3h"}</span>
              <span>•</span>
              <span className="xmas-tabular">
                {formatDurationHms(sessionElapsedSec)} / {formatDurationHms(totalSessionSec)}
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
                <div className="xmas-panel-title">Nhạc Nền Giáng Sinh Không Lời</div>
                <div className="xmas-panel-sub">
                  {tracks.length} bản phối • Tổng thời lượng 3 tiếng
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
                title="Xem danh sách phát 3 tiếng"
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

          <div className="xmas-now-playing">
            <div className="xmas-chapter-row">
              <span className="xmas-chapter">{currentTrack.chapter}</span>
              <span className="xmas-timbre-pill">{TIMBRE_LABELS[currentTrack.timbre]}</span>
            </div>
            <div className="xmas-track-title">
              <Music size={15} aria-hidden="true" />
              <span>
                {currentIndex + 1}. {currentTrack.song.title}
              </span>
            </div>
            <div className="xmas-track-sub">{currentTrack.song.subtitle}</div>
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

          <div className="xmas-session-bar" title="Tiến độ tổng danh sách 3 tiếng">
            <div className="xmas-session-label xmas-tabular">
              <span>Tiến độ 3 tiếng</span>
              <span>
                {formatDurationHms(sessionElapsedSec)} / {formatDurationHms(totalSessionSec)}
              </span>
            </div>
            <div className="xmas-session-track" aria-hidden="true">
              <div className="xmas-session-fill" style={{ width: `${sessionPct}%` }} />
            </div>
          </div>

          {showPlaylist && (
            <div className="xmas-playlist" role="list" aria-label="Danh sách phát 3 tiếng">
              {tracks.map((track, idx) => {
                const active = idx === currentIndex;
                return (
                  <button
                    key={track.uid}
                    type="button"
                    role="listitem"
                    className={`xmas-playlist-item ${active ? "xmas-playlist-item--active" : ""}`}
                    onClick={() => christmasMusic.playTrackAt(idx, 0)}
                  >
                    <span className="xmas-playlist-idx xmas-tabular">{idx + 1}</span>
                    <span className="xmas-playlist-meta">
                      <span className="xmas-playlist-name">{track.song.title}</span>
                      <span className="xmas-playlist-desc">
                        {TIMBRE_LABELS[track.timbre]} • {track.song.subtitle}
                      </span>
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
