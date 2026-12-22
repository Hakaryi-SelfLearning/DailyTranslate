import asyncio
import base64
import hashlib
import os
import re
import time
import urllib.parse
from typing import Any

import httpx

from database import DB_PATH

COVERS_DIR = os.environ.get(
    "COVERS_DIR",
    os.path.join(os.path.dirname(DB_PATH), "covers"),
)
SEED_COVERS_DIR = os.path.join(
    os.path.dirname(os.path.dirname(__file__)),
    "seed_data",
    "covers",
)

_PART_SUFFIX_RE = re.compile(
    r"^(.*?)\s*\((?:Phần|Part)\s+(\d+)\)\s*$",
    re.IGNORECASE,
)

_COVER_LOCKS: dict[str, asyncio.Lock] = {}
_MIME_TO_EXT = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/webp": "webp",
}


def extract_base_title_and_part(title: str) -> tuple[str, int | None]:
    """Split 'Title (Phần 2)' into ('Title', 2), or ('Title', None)."""
    cleaned = (title or "").strip()
    match = _PART_SUFFIX_RE.match(cleaned)
    if match:
        base = match.group(1).strip()
        try:
            part = int(match.group(2))
            if base:
                return base, part
        except ValueError:
            pass
    return cleaned, None


def compute_cover_key(base_title: str) -> str:
    """Deterministic hash key for a base book title."""
    normalized = re.sub(r"\s+", " ", (base_title or "").strip().lower())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]


def ensure_covers_dir() -> str:
    os.makedirs(COVERS_DIR, exist_ok=True)
    return COVERS_DIR


def resolve_cover_path(filename: str) -> str | None:
    """Resolve cover file path from writable COVERS_DIR first, then bundled seed_data/covers."""
    for base_dir in (COVERS_DIR, SEED_COVERS_DIR):
        candidate = os.path.join(base_dir, filename)
        if os.path.isfile(candidate):
            return candidate
    return None


def find_cover_filename(cover_key: str) -> str | None:
    """Return existing cover filename for cover_key if present on disk or in seed_data/covers."""
    if not cover_key:
        return None
    ensure_covers_dir()
    for base_dir in (COVERS_DIR, SEED_COVERS_DIR):
        for ext in ("png", "jpg", "webp"):
            fname = f"{cover_key}.{ext}"
            if os.path.isfile(os.path.join(base_dir, fname)):
                return fname
    return None


def _remove_existing_covers(cover_key: str) -> None:
    ensure_covers_dir()
    for ext in ("png", "jpg", "webp"):
        path = os.path.join(COVERS_DIR, f"{cover_key}.{ext}")
        if os.path.isfile(path):
            try:
                os.remove(path)
            except OSError:
                pass


async def _translate_title_to_visual_scene(
    client: httpx.AsyncClient,
    base_title: str,
    topic_domain: str,
    api_key: str,
) -> str:
    """Use Gemini text model (works on Free Tier) to turn a Vietnamese title into an English visual scene."""
    fallback = f"a cozy literary scene representing {base_title}"
    if not api_key:
        return fallback
    prompt = (
        f"Convert this book title into a short, vivid English visual scene description (15-25 words) "
        f"for an editorial watercolor book cover illustration. Describe concrete objects, scenery, and mood only. "
        f"Do NOT include any words, letters, titles, or text in the scene.\n"
        f"Title: {base_title}\n"
        f"Topic: {topic_domain or 'Daily life'}"
    )
    for model in ("gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"):
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
            resp = await client.post(
                url,
                json={
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.6, "maxOutputTokens": 80},
                },
                timeout=15.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                text = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                    .strip()
                )
                if text:
                    return text.replace('"', "").strip()
        except Exception:
            continue
    return fallback


def _build_cover_prompt(visual_scene: str) -> str:
    return (
        f"Warm editorial book cover illustration of {visual_scene}. "
        "Modern literary watercolor and gouache art style, rich atmospheric lighting, "
        "painterly textures, cozy aesthetic, pure artwork with no text, no letters, "
        "no words, no numbers, no title, no typography, no watermark."
    )


async def _generate_via_generate_content(
    client: httpx.AsyncClient,
    model: str,
    api_key: str,
    prompt: str,
) -> tuple[bytes, str] | None:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload: dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["IMAGE"],
        },
    }
    resp = await client.post(url, json=payload)
    if resp.status_code != 200:
        return None
    data = resp.json()
    for cand in data.get("candidates", []):
        for part in cand.get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                mime = inline.get("mimeType") or inline.get("mime_type") or "image/png"
                return base64.b64decode(inline["data"]), mime
    return None


async def _generate_via_interactions(
    client: httpx.AsyncClient,
    model: str,
    api_key: str,
    prompt: str,
) -> tuple[bytes, str] | None:
    url = "https://generativelanguage.googleapis.com/v1beta/interactions"
    headers = {
        "x-goog-api-key": api_key,
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "input": [{"type": "text", "text": prompt}],
    }
    resp = await client.post(url, headers=headers, json=payload)
    if resp.status_code != 200:
        return None
    data = resp.json()
    output_img = data.get("output_image")
    if isinstance(output_img, dict) and output_img.get("data"):
        mime = output_img.get("mime_type") or output_img.get("mimeType") or "image/png"
        return base64.b64decode(output_img["data"]), mime
    for item in data.get("outputs", []):
        if isinstance(item, dict) and item.get("type") == "image" and item.get("data"):
            mime = item.get("mime_type") or item.get("mimeType") or "image/png"
            return base64.b64decode(item["data"]), mime
    return None


async def _generate_via_pollinations(
    client: httpx.AsyncClient,
    prompt: str,
    seed: int,
) -> tuple[bytes, str] | None:
    encoded = urllib.parse.quote(prompt, safe="")
    url = (
        f"https://image.pollinations.ai/prompt/{encoded}"
        f"?width=768&height=512&nologo=true&seed={seed}"
    )
    resp = await client.get(url, follow_redirects=True, timeout=45.0)
    if resp.status_code != 200:
        return None
    ctype = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
    if not ctype.startswith("image/") or len(resp.content) < 1024:
        return None
    return resp.content, ctype


async def ensure_cover_image(
    base_title: str,
    api_key: str = "",
    topic_domain: str = "",
    force: bool = False,
) -> str | None:
    """Ensure a text-free AI cover image exists for base_title; return filename or None."""
    clean_title = (base_title or "").strip()
    clean_key = (api_key or "").strip()
    if not clean_title:
        return None

    cover_key = compute_cover_key(clean_title)
    if not force:
        existing = find_cover_filename(cover_key)
        if existing:
            return existing

    lock = _COVER_LOCKS.setdefault(cover_key, asyncio.Lock())
    async with lock:
        if not force:
            existing = find_cover_filename(cover_key)
            if existing:
                return existing

        result: tuple[bytes, str] | None = None

        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as client:
            visual_scene = await _translate_title_to_visual_scene(
                client, clean_title, topic_domain, clean_key
            )
            prompt = _build_cover_prompt(visual_scene)

            if clean_key:
                for model in ("gemini-3.1-flash-image", "gemini-2.5-flash-image"):
                    try:
                        result = await _generate_via_generate_content(client, model, clean_key, prompt)
                        if result:
                            break
                    except Exception:
                        continue

                if not result:
                    for model in ("gemini-nano-banana-2.1", "gemini-3.1-flash-image"):
                        try:
                            result = await _generate_via_interactions(client, model, clean_key, prompt)
                            if result:
                                break
                        except Exception:
                            continue

            if not result:
                seed = int(time.time()) if force else (int(cover_key[:8], 16) % 1000000)
                try:
                    result = await _generate_via_pollinations(client, prompt, seed)
                except Exception:
                    result = None

        if not result:
            return None

        img_bytes, mime = result
        ext = _MIME_TO_EXT.get(mime.lower(), "png")
        ensure_covers_dir()
        _remove_existing_covers(cover_key)
        fname = f"{cover_key}.{ext}"
        out_path = os.path.join(COVERS_DIR, fname)
        with open(out_path, "wb") as f:
            f.write(img_bytes)
        return fname
