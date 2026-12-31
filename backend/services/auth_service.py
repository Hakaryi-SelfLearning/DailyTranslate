import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

_TOKEN_CACHE: dict[str, tuple[float, dict[str, str]]] = {}
_TOKEN_TTL_SECONDS = 60.0


class AuthApiError(Exception):
    """User-friendly authentication error mapped from Supabase Auth."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def get_supabase_auth_config(conn: Any) -> tuple[str, str]:
    """Read Supabase URL and Key from env overrides or global settings table."""
    env_url = os.environ.get("SUPABASE_URL", "").strip()
    env_key = os.environ.get("SUPABASE_KEY", "").strip()
    if env_url and env_key:
        return env_url.rstrip("/"), env_key

    rows = conn.execute(
        "SELECT key, value FROM settings WHERE key IN ('supabase_url', 'supabase_key')"
    ).fetchall()
    cfg = {r["key"]: r["value"] for r in rows}
    url = (env_url or cfg.get("supabase_url", "")).strip().rstrip("/")
    key = (env_key or cfg.get("supabase_key", "")).strip()
    return url, key


def _auth_headers(supabase_key: str, bearer_token: str | None = None) -> dict[str, str]:
    key = supabase_key.strip()
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    if bearer_token:
        headers["Authorization"] = f"Bearer {bearer_token}"
    elif not key.startswith("sb_"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


def _extract_user_info(raw_user: dict[str, Any] | None) -> dict[str, str] | None:
    if not raw_user or not raw_user.get("id"):
        return None
    meta = raw_user.get("user_metadata") or {}
    full_name = str(meta.get("full_name") or meta.get("name") or "").strip()
    email = str(raw_user.get("email") or "").strip()
    return {
        "id": str(raw_user["id"]),
        "email": email,
        "full_name": full_name or (email.split("@")[0] if email else "Người dùng"),
    }


def _map_supabase_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
    except Exception:
        data = {}

    raw_msg = str(
        data.get("msg")
        or data.get("error_description")
        or data.get("message")
        or data.get("error")
        or ""
    ).strip()
    lower = raw_msg.lower()

    if "invalid login credentials" in lower or "invalid_credentials" in lower:
        return "Email hoặc mật khẩu không đúng."
    if "email not confirmed" in lower:
        return "Email chưa được xác nhận. Vui lòng kiểm tra hộp thư để kích hoạt tài khoản."
    if "user already registered" in lower or "already been registered" in lower or "email_exists" in lower:
        return "Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập."
    if "password should be at least" in lower or "weak_password" in lower:
        return "Mật khẩu cần có ít nhất 8 ký tự."
    if (
        "unable to validate email" in lower
        or "invalid format" in lower
        or "is invalid" in lower
        or "invalid email" in lower
    ):
        return "Địa chỉ email không hợp lệ. Vui lòng dùng địa chỉ email thật (ví dụ: ten@gmail.com)."
    if "rate limit" in lower or resp.status_code == 429:
        return "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút."
    if "signup is disabled" in lower:
        return "Hệ thống tạm khóa đăng ký mới trên Supabase."
    return raw_msg or f"Lỗi xác thực Supabase (HTTP {resp.status_code})."


async def supabase_signup(
    supabase_url: str,
    supabase_key: str,
    email: str,
    password: str,
    full_name: str,
) -> dict[str, Any]:
    if not supabase_url or not supabase_key:
        raise AuthApiError("Hệ thống chưa cấu hình Supabase Auth.", 500)

    endpoint = f"{supabase_url}/auth/v1/signup"
    payload = {
        "email": email.strip(),
        "password": password,
        "data": {"full_name": full_name.strip()},
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(endpoint, headers=_auth_headers(supabase_key), json=payload)
    except Exception as exc:
        raise AuthApiError(f"Không thể kết nối máy chủ xác thực: {exc}", 502) from exc

    if resp.status_code not in (200, 201):
        raise AuthApiError(_map_supabase_error(resp), 400 if resp.status_code < 500 else 502)

    data = resp.json()
    raw_user = data.get("user") or (data if data.get("id") else None)
    user = _extract_user_info(raw_user)
    access_token = data.get("access_token") or ""
    refresh_token = data.get("refresh_token") or ""
    needs_confirmation = bool(user and not access_token)
    return {
        "user": user,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "needs_confirmation": needs_confirmation,
    }


async def supabase_login(
    supabase_url: str,
    supabase_key: str,
    email: str,
    password: str,
) -> dict[str, Any]:
    if not supabase_url or not supabase_key:
        raise AuthApiError("Hệ thống chưa cấu hình Supabase Auth.", 500)

    endpoint = f"{supabase_url}/auth/v1/token?grant_type=password"
    payload = {"email": email.strip(), "password": password}
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(endpoint, headers=_auth_headers(supabase_key), json=payload)
    except Exception as exc:
        raise AuthApiError(f"Không thể kết nối máy chủ xác thực: {exc}", 502) from exc

    if resp.status_code != 200:
        raise AuthApiError(_map_supabase_error(resp), 401 if resp.status_code in (400, 401) else 502)

    data = resp.json()
    user = _extract_user_info(data.get("user"))
    access_token = data.get("access_token") or ""
    if not user or not access_token:
        raise AuthApiError("Không nhận được thông tin phiên đăng nhập từ Supabase.", 502)

    return {
        "user": user,
        "access_token": access_token,
        "refresh_token": data.get("refresh_token") or "",
        "needs_confirmation": False,
    }


async def supabase_recover(supabase_url: str, supabase_key: str, email: str) -> None:
    if not supabase_url or not supabase_key:
        raise AuthApiError("Hệ thống chưa cấu hình Supabase Auth.", 500)

    endpoint = f"{supabase_url}/auth/v1/recover"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                endpoint,
                headers=_auth_headers(supabase_key),
                json={"email": email.strip()},
            )
    except Exception as exc:
        raise AuthApiError(f"Không thể kết nối máy chủ xác thực: {exc}", 502) from exc

    if resp.status_code not in (200, 204):
        raise AuthApiError(_map_supabase_error(resp), 400 if resp.status_code < 500 else 502)


async def verify_supabase_token(
    supabase_url: str,
    supabase_key: str,
    token: str,
) -> dict[str, str] | None:
    clean_token = token.strip()
    if not clean_token or not supabase_url or not supabase_key:
        return None

    cache_key = hashlib.sha256(clean_token.encode("utf-8")).hexdigest()
    now = time.monotonic()
    cached = _TOKEN_CACHE.get(cache_key)
    if cached:
        exp, user_info = cached
        if now < exp:
            return user_info
        _TOKEN_CACHE.pop(cache_key, None)

    endpoint = f"{supabase_url}/auth/v1/user"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                endpoint,
                headers=_auth_headers(supabase_key, bearer_token=clean_token),
            )
    except Exception:
        return None

    if resp.status_code != 200:
        return None

    user_info = _extract_user_info(resp.json())
    if not user_info:
        return None

    # Keep cache bounded
    if len(_TOKEN_CACHE) > 512:
        expired = [k for k, (exp, _) in _TOKEN_CACHE.items() if exp <= now]
        for k in expired:
            _TOKEN_CACHE.pop(k, None)
        if len(_TOKEN_CACHE) > 512:
            _TOKEN_CACHE.clear()

    _TOKEN_CACHE[cache_key] = (now + _TOKEN_TTL_SECONDS, user_info)
    return user_info


async def supabase_refresh(
    supabase_url: str,
    supabase_key: str,
    refresh_token: str,
) -> dict[str, Any]:
    if not supabase_url or not supabase_key:
        raise AuthApiError("Hệ thống chưa cấu hình Supabase Auth.", 500)
    clean_refresh = refresh_token.strip()
    if not clean_refresh:
        raise AuthApiError("Thiếu refresh token.", 401)

    endpoint = f"{supabase_url}/auth/v1/token?grant_type=refresh_token"
    payload = {"refresh_token": clean_refresh}
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(endpoint, headers=_auth_headers(supabase_key), json=payload)
    except Exception as exc:
        raise AuthApiError(f"Không thể kết nối máy chủ xác thực: {exc}", 502) from exc

    if resp.status_code != 200:
        raise AuthApiError(_map_supabase_error(resp), 401 if resp.status_code in (400, 401) else 502)

    data = resp.json()
    user = _extract_user_info(data.get("user"))
    access_token = data.get("access_token") or ""
    if not user or not access_token:
        raise AuthApiError("Không nhận được thông tin phiên đăng nhập từ Supabase.", 502)

    return {
        "user": user,
        "access_token": access_token,
        "refresh_token": data.get("refresh_token") or clean_refresh,
        "needs_confirmation": False,
    }


LOCAL_TOKEN_PREFIX = "dtloc_"
LOCAL_REFRESH_PREFIX = "dtref_"


def _local_refresh_secret(password_hash: str) -> bytes:
    base = (
        os.environ.get("AUTH_SECRET")
        or os.environ.get("ADMIN_PASSWORD")
        or "dailytranslate-local-secret"
    )
    return f"{base}:{password_hash}".encode("utf-8")


def create_local_refresh_token(user_id: str, password_hash: str, ttl_days: int = 90) -> str:
    payload = {"uid": user_id, "exp": int(time.time()) + ttl_days * 86400}
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(
        _local_refresh_secret(password_hash),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    return f"{LOCAL_REFRESH_PREFIX}{payload_b64}.{sig}"


def refresh_local_session(conn: Any, refresh_token: str) -> dict[str, Any]:
    clean = (refresh_token or "").strip()
    if not clean.startswith(LOCAL_REFRESH_PREFIX):
        raise AuthApiError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", 401)

    body = clean[len(LOCAL_REFRESH_PREFIX) :]
    if "." not in body:
        raise AuthApiError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", 401)
    payload_b64, sig = body.rsplit(".", 1)
    if not payload_b64 or not sig:
        raise AuthApiError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", 401)

    try:
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        user_id = str(payload.get("uid") or "").strip()
        exp = int(payload.get("exp") or 0)
    except Exception as exc:
        raise AuthApiError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", 401) from exc

    if not user_id or exp <= int(time.time()):
        raise AuthApiError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", 401)

    row = conn.execute(
        "SELECT id, username, email, full_name, password_hash FROM local_users WHERE id = ? LIMIT 1",
        (user_id,),
    ).fetchone()
    if not row:
        raise AuthApiError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", 401)

    expected_sig = hmac.new(
        _local_refresh_secret(row["password_hash"]),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise AuthApiError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.", 401)

    raw_token = f"{LOCAL_TOKEN_PREFIX}{secrets.token_urlsafe(32)}"
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now_dt = datetime.now(timezone.utc)
    expires_at = (now_dt + timedelta(days=30)).isoformat()
    conn.execute(
        """
        INSERT INTO local_sessions (token_hash, user_id, expires_at, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (token_hash, row["id"], expires_at, now_dt.isoformat()),
    )
    conn.commit()
    return {
        "user": {
            "id": row["id"],
            "email": row["email"] or row["username"],
            "full_name": row["full_name"] or row["username"],
        },
        "access_token": raw_token,
        "refresh_token": create_local_refresh_token(row["id"], row["password_hash"]),
        "needs_confirmation": False,
    }


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = (stored_hash or "").split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    try:
        salt = bytes.fromhex(parts[1])
        expected = bytes.fromhex(parts[2])
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def upsert_local_user(
    conn: Any,
    user_id: str,
    username: str,
    password: str,
    full_name: str = "Admin",
    email: str = "",
    role: str = "admin",
) -> None:
    now = datetime.now(timezone.utc).isoformat()
    pw_hash = hash_password(password)
    conn.execute(
        """
        INSERT INTO local_users (id, username, email, full_name, password_hash, role, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            username = excluded.username,
            email = excluded.email,
            full_name = excluded.full_name,
            password_hash = excluded.password_hash,
            role = excluded.role
        """,
        (user_id, username.strip(), email.strip(), full_name.strip(), pw_hash, role, now),
    )


def login_local_user(conn: Any, identifier: str, password: str) -> dict[str, Any] | None:
    clean_id = identifier.strip()
    if not clean_id:
        return None
    row = conn.execute(
        """
        SELECT * FROM local_users
        WHERE LOWER(username) = LOWER(?)
           OR (email != '' AND LOWER(email) = LOWER(?))
        LIMIT 1
        """,
        (clean_id, clean_id),
    ).fetchone()
    if not row:
        return None
    if not verify_password(password, row["password_hash"]):
        raise AuthApiError("Tài khoản hoặc mật khẩu không đúng.", 401)

    raw_token = f"{LOCAL_TOKEN_PREFIX}{secrets.token_urlsafe(32)}"
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now_dt = datetime.now(timezone.utc)
    expires_at = (now_dt + timedelta(days=30)).isoformat()
    conn.execute(
        """
        INSERT INTO local_sessions (token_hash, user_id, expires_at, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (token_hash, row["id"], expires_at, now_dt.isoformat()),
    )
    conn.commit()
    return {
        "user": {
            "id": row["id"],
            "email": row["email"] or row["username"],
            "full_name": row["full_name"] or row["username"],
        },
        "access_token": raw_token,
        "refresh_token": create_local_refresh_token(row["id"], row["password_hash"]),
        "needs_confirmation": False,
    }


def verify_local_token(conn: Any, token: str) -> dict[str, str] | None:
    clean = token.strip()
    if not clean.startswith(LOCAL_TOKEN_PREFIX):
        return None
    token_hash = hashlib.sha256(clean.encode("utf-8")).hexdigest()
    row = conn.execute(
        """
        SELECT u.id, u.username, u.email, u.full_name, s.expires_at
        FROM local_sessions s
        JOIN local_users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        LIMIT 1
        """,
        (token_hash,),
    ).fetchone()
    if not row:
        return None
    try:
        exp_dt = datetime.fromisoformat(row["expires_at"])
        if exp_dt <= datetime.now(timezone.utc):
            conn.execute("DELETE FROM local_sessions WHERE token_hash = ?", (token_hash,))
            conn.commit()
            return None
    except Exception:
        return None
    return {
        "id": row["id"],
        "email": row["email"] or row["username"],
        "full_name": row["full_name"] or row["username"],
    }


def bootstrap_admin_from_env(conn: Any, user_id: str = "local-admin") -> bool:
    """Ensure local admin user exists when ADMIN_PASSWORD is provided via environment."""
    password = os.environ.get("ADMIN_PASSWORD", "")
    if not password:
        return False

    username = (os.environ.get("ADMIN_USERNAME") or "admin").strip() or "admin"
    email = (os.environ.get("ADMIN_EMAIL") or "admin@dailytranslate.local").strip()
    full_name = (os.environ.get("ADMIN_FULL_NAME") or "Admin").strip() or "Admin"

    existing = conn.execute(
        "SELECT username, email, full_name, password_hash FROM local_users WHERE id = ? LIMIT 1",
        (user_id,),
    ).fetchone()
    if (
        existing
        and existing["username"] == username
        and existing["email"] == email
        and existing["full_name"] == full_name
        and verify_password(password, existing["password_hash"])
    ):
        return True

    upsert_local_user(
        conn,
        user_id=user_id,
        username=username,
        password=password,
        full_name=full_name,
        email=email,
        role="admin",
    )
    conn.commit()
    return True
