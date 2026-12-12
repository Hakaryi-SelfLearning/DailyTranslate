export type PlaylistPresetId = "upbeat" | "ballad";

export interface PlaylistPresetInfo {
  id: PlaylistPresetId;
  label: string;
  description: string;
}

export const PLAYLIST_PRESETS: readonly PlaylistPresetInfo[] = [
  { id: "upbeat", label: "Giáng Sinh Sôi Động", description: "Nhạc có lời rộn ràng" },
  { id: "ballad", label: "Giáng Sinh Ballad", description: "Nhạc có lời ấm áp" },
];

export interface ChristmasSong {
  id: string;
  title: string;
  artist: string;
  src: string;
  durationSec: number;
}

export const UPBEAT_CHRISTMAS_SONGS: readonly ChristmasSong[] = [
  {
    id: "my-only-wish",
    title: "My Only Wish (This Year)",
    artist: "Britney Spears",
    src: "/audio/christmas/01-my-only-wish.mp3",
    durationSec: 253,
  },
  {
    id: "all-i-want-for-christmas-is-you",
    title: "All I Want for Christmas Is You",
    artist: "Mariah Carey",
    src: "/audio/christmas/02-all-i-want-for-christmas-is-you.mp3",
    durationSec: 242,
  },
  {
    id: "santa-tell-me",
    title: "Santa Tell Me",
    artist: "Ariana Grande",
    src: "/audio/christmas/03-santa-tell-me.mp3",
    durationSec: 204,
  },
  {
    id: "underneath-the-tree",
    title: "Underneath the Tree",
    artist: "Kelly Clarkson",
    src: "/audio/christmas/05-underneath-the-tree.mp3",
    durationSec: 231,
  },
  {
    id: "rockin-around-the-christmas-tree",
    title: "Rockin' Around the Christmas Tree",
    artist: "Brenda Lee",
    src: "/audio/christmas/07-rockin-around-the-christmas-tree.mp3",
    durationSec: 127,
  },
  {
    id: "feliz-navidad",
    title: "Feliz Navidad",
    artist: "José Feliciano",
    src: "/audio/christmas/08-feliz-navidad.mp3",
    durationSec: 183,
  },
  {
    id: "its-the-most-wonderful-time-of-the-year",
    title: "It's the Most Wonderful Time of the Year",
    artist: "Andy Williams",
    src: "/audio/christmas/10-its-the-most-wonderful-time-of-the-year.mp3",
    durationSec: 154,
  },
  {
    id: "i-saw-mommy-kissing-santa-claus",
    title: "I Saw Mommy Kissing Santa Claus",
    artist: "Jackson 5",
    src: "/audio/christmas/12-i-saw-mommy-kissing-santa-claus.mp3",
    durationSec: 181,
  },
  {
    id: "dau-lai-vao-day",
    title: "Đâu Lại Vào Đấy",
    artist: "Bùi Công Nam, Anh Tú, Lâm Bảo Ngọc (XHTDRLX3)",
    src: "/audio/christmas/19-dau-lai-vao-day.m4a",
    durationSec: 249,
  },
];

export const BALLAD_CHRISTMAS_SONGS: readonly ChristmasSong[] = [
  {
    id: "last-christmas",
    title: "Last Christmas",
    artist: "Ariana Grande",
    src: "/audio/christmas/04-last-christmas.mp3",
    durationSec: 207,
  },
  {
    id: "mistletoe",
    title: "Mistletoe",
    artist: "Justin Bieber",
    src: "/audio/christmas/06-mistletoe.mp3",
    durationSec: 186,
  },
  {
    id: "its-beginning-to-look-a-lot-like-christmas",
    title: "It's Beginning to Look a Lot Like Christmas",
    artist: "Michael Bublé",
    src: "/audio/christmas/09-its-beginning-to-look-a-lot-like-christmas.mp3",
    durationSec: 207,
  },
  {
    id: "let-it-snow",
    title: "Let It Snow! Let It Snow! Let It Snow!",
    artist: "Frank Sinatra",
    src: "/audio/christmas/11-let-it-snow.mp3",
    durationSec: 156,
  },
  {
    id: "have-yourself-a-merry-little-christmas",
    title: "Have Yourself a Merry Little Christmas",
    artist: "Frank Sinatra",
    src: "/audio/christmas/13-have-yourself-a-merry-little-christmas.mp3",
    durationSec: 216,
  },
  {
    id: "give-love-on-christmas-day",
    title: "Give Love on Christmas Day",
    artist: "Jackson 5",
    src: "/audio/christmas/14-give-love-on-christmas-day.mp3",
    durationSec: 184,
  },
  {
    id: "let-it-snow-matthew-ifield",
    title: "Let It Snow",
    artist: "Matthew Ifield",
    src: "/audio/christmas/15-let-it-snow-matthew-ifield.mp3",
    durationSec: 151,
  },
  {
    id: "silent-night",
    title: "Silent Night",
    artist: "Michael Bublé",
    src: "/audio/christmas/18-silent-night.mp3",
    durationSec: 230,
  },
];

export function getSongsForPlaylist(preset: PlaylistPresetId): ChristmasSong[] {
  const source = preset === "ballad" ? BALLAD_CHRISTMAS_SONGS : UPBEAT_CHRISTMAS_SONGS;
  return source.map((song) => ({ ...song }));
}

export function formatDurationHms(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatDurationMs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
