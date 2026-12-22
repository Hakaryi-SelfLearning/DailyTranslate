import { type FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { api, setAuthToken, setRefreshToken } from "../api/client";
import type { AuthUser } from "../types";
import "./AuthPage.css";

type AuthMode = "login" | "register";
type FormView = AuthMode | "recover";

interface AuthPageProps {
  initialMode?: AuthMode;
  onAuthSuccess: (user: AuthUser) => void;
  onBack?: () => void;
}

const ROWS = Array.from({ length: 28 });
const VIEW_W = 1000;
const VIEW_H = 600;
const FOREST_GREEN = "#2d5a43";

/**
 * Start offsets (0..1) for each row: random each call, but smooth from row to
 * row (two sine waves with random phases), so neighbours move together and
 * the edge bends instead of breaking.
 */
export function rowOffsets(): number[] {
  const a = Math.random() * Math.PI * 2;
  const b = Math.random() * Math.PI * 2;
  const raw = ROWS.map(
    (_, i) => 0.65 * Math.sin(a + i * 0.62) + 0.35 * Math.sin(b + i * 1.45)
  );
  const lo = Math.min(...raw);
  const hi = Math.max(...raw);
  return raw.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function restingLoginLeftX(rowIdx: number): number {
  const t = rowIdx / (ROWS.length - 1);
  // Subtle organic S-curve matching the reference video divider
  return 565 + Math.sin(t * Math.PI * 1.85 + 0.55) * 26 - (t - 0.5) * 18;
}

function restingRegisterRightX(rowIdx: number): number {
  const t = rowIdx / (ROWS.length - 1);
  return 435 - Math.sin(t * Math.PI * 1.85 + 0.55) * 26 + (t - 0.5) * 18;
}

function buildSmoothEdgePath(
  getLeftX: (i: number) => number,
  getRightX: (i: number) => number
): string {
  const n = ROWS.length;
  const ys = ROWS.map((_, i) => (i / (n - 1)) * VIEW_H);
  const lefts = ROWS.map((_, i) => getLeftX(i));
  const rights = ROWS.map((_, i) => getRightX(i));

  // Trace down the right edge, then up the left edge
  let d = `M ${rights[0].toFixed(1)} ${ys[0].toFixed(1)} `;
  for (let i = 1; i < n - 1; i++) {
    const mx = (rights[i] + rights[i + 1]) / 2;
    const my = (ys[i] + ys[i + 1]) / 2;
    d += `Q ${rights[i].toFixed(1)} ${ys[i].toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)} `;
  }
  d += `L ${rights[n - 1].toFixed(1)} ${ys[n - 1].toFixed(1)} `;
  d += `L ${lefts[n - 1].toFixed(1)} ${ys[n - 1].toFixed(1)} `;
  for (let i = n - 2; i >= 1; i--) {
    const mx = (lefts[i] + lefts[i - 1]) / 2;
    const my = (ys[i] + ys[i - 1]) / 2;
    d += `Q ${lefts[i].toFixed(1)} ${ys[i].toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)} `;
  }
  d += `L ${lefts[0].toFixed(1)} ${ys[0].toFixed(1)} Z`;
  return d;
}

function getRestingPath(mode: AuthMode): string {
  if (mode === "login") {
    return buildSmoothEdgePath(restingLoginLeftX, () => VIEW_W);
  }
  return buildSmoothEdgePath(() => 0, restingRegisterRightX);
}

export function AuthPage({ initialMode = "login", onAuthSuccess, onBack }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [formView, setFormView] = useState<FormView>(initialMode);
  const [wavePath, setWavePath] = useState<string>(() => getRestingPath(initialMode));
  const [contentHidden, setContentHidden] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showTerms, setShowTerms] = useState(false);

  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const switchMode = (target: AuthMode) => {
    if (isAnimating || target === mode) {
      setFormView(target);
      setErrorMsg(null);
      setInfoMsg(null);
      return;
    }

    setErrorMsg(null);
    setInfoMsg(null);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setMode(target);
      setFormView(target);
      setWavePath(getRestingPath(target));
      return;
    }

    setIsAnimating(true);
    setContentHidden(true);

    const coverOffsets = rowOffsets();
    const revealOffsets = rowOffsets();
    const coverDuration = 400;
    const revealDuration = 440;
    const startTime = performance.now();
    let swapped = false;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      if (elapsed < coverDuration) {
        const rawT = Math.min(1, elapsed / coverDuration);
        const p = easeInOutCubic(rawT);
        const lobe = Math.sin(rawT * Math.PI);

        if (target === "register") {
          // Sweep green edge right -> left until card is fully green
          setWavePath(
            buildSmoothEdgePath(
              (i) => {
                const startX = restingLoginLeftX(i);
                const base = startX + (-120 - startX) * p;
                return Math.min(VIEW_W, base - coverOffsets[i] * 210 * lobe);
              },
              () => VIEW_W
            )
          );
        } else {
          // Sweep green edge left -> right until card is fully green
          setWavePath(
            buildSmoothEdgePath(
              () => 0,
              (i) => {
                const startX = restingRegisterRightX(i);
                const base = startX + (VIEW_W + 120 - startX) * p;
                return Math.max(0, base + coverOffsets[i] * 210 * lobe);
              }
            )
          );
        }
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      if (!swapped) {
        swapped = true;
        setMode(target);
        setFormView(target);
      }

      const revealElapsed = elapsed - coverDuration;
      if (revealElapsed < revealDuration) {
        const rawT = Math.min(1, revealElapsed / revealDuration);
        const p = easeInOutCubic(rawT);
        const lobe = Math.sin(rawT * Math.PI);

        if (target === "register") {
          // Recede right edge from full green -> resting left panel
          setWavePath(
            buildSmoothEdgePath(
              () => 0,
              (i) => {
                const endX = restingRegisterRightX(i);
                const base = VIEW_W + 120 + (endX - (VIEW_W + 120)) * p;
                return Math.max(0, base - revealOffsets[i] * 200 * lobe);
              }
            )
          );
        } else {
          // Recede left edge from full green -> resting right panel
          setWavePath(
            buildSmoothEdgePath(
              (i) => {
                const endX = restingLoginLeftX(i);
                const base = -120 + (endX - -120) * p;
                return Math.min(VIEW_W, base + revealOffsets[i] * 200 * lobe);
              },
              () => VIEW_W
            )
          );
        }

        if (rawT > 0.45) {
          setContentHidden(false);
        }
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      setWavePath(getRestingPath(target));
      setContentHidden(false);
      setIsAnimating(false);
      rafRef.current = null;
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (formView === "recover") {
        await api.authRecover(email.trim());
        setInfoMsg(
          "Đã gửi liên kết đặt lại mật khẩu. Vui lòng kiểm tra hộp thư email của bạn."
        );
        return;
      }

      if (formView === "register") {
        const res = await api.authRegister(fullName.trim(), email.trim(), password);
        if (res.needs_confirmation || !res.access_token || !res.user) {
          setInfoMsg(
            "Đăng ký thành công! Vui lòng mở email để xác nhận tài khoản rồi quay lại đăng nhập."
          );
          return;
        }
        setAuthToken(res.access_token);
        setRefreshToken(res.refresh_token || null);
        onAuthSuccess(res.user);
        return;
      }

      const res = await api.authLogin(email.trim(), password);
      if (!res.access_token || !res.user) {
        setErrorMsg("Không nhận được phiên đăng nhập hợp lệ.");
        return;
      }
      setAuthToken(res.access_token);
      setRefreshToken(res.refresh_token || null);
      onAuthSuccess(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Đã có lỗi xảy ra.");
    } finally {
      setLoading(false);
    }
  };

  const isRegisterSide = mode === "register";

  const illustrationPanel = (
    <div
      className={`auth-panel auth-art-panel ${contentHidden ? "auth-panel--hidden" : ""} ${
        isRegisterSide ? "md:order-2" : "md:order-1"
      }`}
    >
      {/* Top Row: Brand & optional Back button */}
      <div
        className={`flex items-center gap-3 ${
          isRegisterSide ? "justify-between flex-row-reverse" : "justify-between"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#2d5a43] text-white flex items-center justify-center shadow-sm">
            <span
              className="material-symbols-outlined text-[20px]"
              style={{ fontVariationSettings: "'FILL' 1" }}
              aria-hidden="true"
            >
              translate
            </span>
          </div>
          <div className={isRegisterSide ? "text-right" : "text-left"}>
            <div className="font-headline font-bold text-[15px] tracking-tight text-[#1f4734] leading-tight">
              DailyTranslate
            </div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-[#527362] font-semibold">
              Luyện dịch mỗi ngày
            </div>
          </div>
        </div>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3f6a54] hover:text-[#1f4734] px-2.5 py-1.5 rounded-full hover:bg-[#eef5f1] transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Dùng thử</span>
          </button>
        )}
      </div>

      {/* Center Christmas Illustration */}
      <div className="my-4 flex items-center justify-center">
        <img
          src="/auth-winter-scene.webp"
          alt="Minh họa mùa đông DailyTranslate"
          className="w-full max-w-[460px] max-h-[440px] object-contain mix-blend-multiply select-none pointer-events-none"
        />
      </div>

      {/* Bottom Copyright */}
      <div
        className={`text-[11px] leading-relaxed text-[#718a7d] ${
          isRegisterSide ? "text-right" : "text-left"
        }`}
      >
        <div>© 2026 DailyTranslate</div>
        <div>Luyện dịch Anh – Việt thông minh</div>
      </div>
    </div>
  );

  const formPanel = (
    <div
      className={`auth-panel auth-form-panel ${contentHidden ? "auth-panel--hidden" : ""} ${
        isRegisterSide ? "md:order-1" : "md:order-2"
      }`}
    >
      <div className="w-full max-w-[360px] mx-auto">
        <h1 className="font-headline text-[34px] font-light tracking-tight text-white text-center mb-6">
          {formView === "recover"
            ? "Khôi phục"
            : formView === "register"
              ? "Đăng ký"
              : "Đăng nhập"}
        </h1>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-2xl bg-red-500/20 border border-red-200/40 px-3.5 py-2.5 text-xs text-red-50 leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div
            role="status"
            className="mb-4 rounded-2xl bg-emerald-400/20 border border-emerald-200/40 px-3.5 py-2.5 text-xs text-emerald-50 leading-relaxed"
          >
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {formView === "register" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-fullname" className="text-xs font-medium text-white/90 pl-1">
                Họ và tên
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nhập họ và tên của bạn"
                className="auth-input"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-email" className="text-xs font-medium text-white/90 pl-1">
              {formView === "login" ? "Email hoặc tên đăng nhập" : "Email"}
            </label>
            <input
              id="auth-email"
              type={formView === "login" ? "text" : "email"}
              required
              autoComplete={formView === "login" ? "username" : "email"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@email.com"
              className="auth-input"
            />
          </div>

          {formView !== "recover" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium text-white/90 pl-1">
                Mật khẩu
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={formView === "register" ? 8 : 1}
                  autoComplete={formView === "register" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={formView === "register" ? "Ít nhất 8 ký tự" : "Nhập mật khẩu"}
                  className="auth-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/70 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {formView === "login" && (
                <div className="text-right pr-1">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setFormView("recover");
                    }}
                    className="text-[11px] text-white/75 hover:text-white transition-colors"
                  >
                    Quên mật khẩu?
                  </button>
                </div>
              )}
            </div>
          )}

          <button type="submit" disabled={loading} className="auth-submit-btn mt-2">
            {loading
              ? "Đang xử lý..."
              : formView === "recover"
                ? "Gửi liên kết đặt lại"
                : formView === "register"
                  ? "Tạo tài khoản"
                  : "Đăng nhập"}
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-white/80">
          {formView === "recover" ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setInfoMsg(null);
                setFormView("login");
              }}
              className="underline underline-offset-4 hover:text-white font-medium"
            >
              Quay lại đăng nhập
            </button>
          ) : formView === "login" ? (
            <>
              <span>Chưa có tài khoản? </span>
              <button
                type="button"
                onClick={() => switchMode("register")}
                className="underline underline-offset-4 hover:text-white font-semibold"
              >
                Đăng ký ngay
              </button>
            </>
          ) : (
            <>
              <span>Đã có tài khoản? </span>
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="underline underline-offset-4 hover:text-white font-semibold"
              >
                Đăng nhập
              </button>
            </>
          )}
        </div>

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => setShowTerms((prev) => !prev)}
            className="text-[11px] text-white/60 hover:text-white/90 underline underline-offset-4 transition-colors"
          >
            Điều khoản sử dụng
          </button>
          {showTerms && (
            <p className="mt-2 text-[11px] text-white/75 leading-relaxed bg-black/15 rounded-xl px-3 py-2">
              Bài đọc, thẻ từ vựng và tiến độ của bạn được lưu tách riêng theo tài khoản. Bạn có
              thể dùng API mặc định hoặc nhập Gemini API Key cá nhân trong Cài đặt.
            </p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="auth-backdrop">
      <div className={`auth-card ${isRegisterSide ? "auth-card--register" : ""}`}>
        {/* Liquid Wave Forest-Green Layer */}
        <svg
          className="auth-wave-svg"
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={wavePath} fill={FOREST_GREEN} />
        </svg>

        {illustrationPanel}
        {formPanel}
      </div>
    </div>
  );
}
