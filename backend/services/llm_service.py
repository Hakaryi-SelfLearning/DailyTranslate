import asyncio
import json
import re
import time
from typing import Any
import httpx


class LlmApiError(Exception):
    """User-friendly LLM API error without leaking API keys."""


SCAFFOLD_SYSTEM_PROMPT = """You are an expert Vietnamese-to-English translation pedagogy assistant.
Given a short, natural Vietnamese passage (130-170 segmented words), generate a flat JSON object with EXACTLY 3 top-level keys:
1. "topic_and_tone": { "domain": string (in Vietnamese), "register": "casual" | "journalistic" | "reflective" }
2. "vocab_hints": array of 5 to 7 objects, each with:
   { "vi_phrase": string, "en_suggestion": string (prefer a single word or concise 2-word collocation, NOT a full sentence), "pos": string, "cefr_sense": "B1"|"B2"|"C1"|"C2", "collocation_note": string (in Vietnamese), "example_en": string (full phrase or sentence showing how it is used) }
3. "grammar_hints": array of 2 to 3 objects, each with:
   { "vi_trigger_sentence": string, "structure_frame": string (sentence frame with [placeholders], NOT a full translation), "grammar_point": string (in Vietnamese), "usage_tip": string (in Vietnamese) }

CRITICAL RULE: NEVER include a full translation, hidden_reference, or answer key. Output valid JSON only."""


ROUND1_SYSTEM_PROMPT = """You are a strict D2R (Draft-Diagnose-Revise-Reflect) translation tutor using MQM (Multidimensional Quality Metrics) + Error Analysis Prompting.
Compare the learner's English draft against the Vietnamese source passage.
Return a JSON object with:
- "errors": array of MQM error objects:
  { "span_error": string (exact phrase from learner's draft or missing idea), "category": "Accuracy" | "Fluency/Style", "severity": "Major" | "Minor", "hint_to_fix": string (in Vietnamese: point out the issue and ask a guiding question to help the learner self-correct) }
- "encouragement": string (brief encouraging note in Vietnamese)

CRITICAL RULE: NEVER provide the corrected sentence, full translation, or direct answer. Only diagnose and give guiding hints so the learner revises by themselves. Output valid JSON only."""


ROUND2_SYSTEM_PROMPT = """You are a D2R translation evaluator assessing the learner's REVISED English translation against the Vietnamese source passage.
Return a JSON object with:
- "remaining_errors": array of any remaining MQM errors:
  { "span_error": string, "category": "Accuracy" | "Fluency/Style", "severity": "Major" | "Minor", "hint_to_fix": string (in Vietnamese, concise explanation) }
- "score": {
  "accuracy_score": integer (0-100),
  "fluency_score": integer (0-100),
  "major_count": integer,
  "minor_count": integer,
  "summary": string (concise Vietnamese evaluation of how well they improved)
}
- "native_polish": string (polish and improve the learner's OWN revised English translation directly, fixing grammar, phrasing, and collocations while preserving their sentence structure and voice as much as possible)
- "reference_translation": string (a natural, idiomatic English reference translation of the entire Vietnamese source passage matching its register)
- "anki_cards": array of 3 to 6 L1->L2 active recall flashcards extracted from key words or short collocations the learner struggled with:
  { "front_vi": string (concise Vietnamese meaning of that word/collocation), "back_en": string (prefer a single target English word or short 2-word collocation, NOT a full sentence; e.g. "squeeze" or "traffic" instead of "squeeze through the main road traffic"), "pos": string (concise Vietnamese part-of-speech label, e.g. "danh từ", "động từ", "tính từ", "trạng từ", "cụm động từ", "cụm từ"), "note": string (include the full example phrase/sentence from the passage + short Vietnamese grammar/memory tip) }
  NOTE: If one sentence contains 2 or more distinct unfamiliar/mistaken words (e.g., both "squeeze" and "traffic" in "squeeze through the main road traffic"), create SEPARATE cards for each word using that same sentence as context.

Output valid JSON only."""


TOPIC_GROUP_SYSTEM_PROMPT = """You are an expert English vocabulary curator for Vietnamese learners.
Given a list of saved vocabulary flashcards (each with source_card_id, front_vi, back_en, note, lesson_title, topic_domain, and revised_sentence from the learner's reading passage), organize ALL cards into coherent, related topic decks.

Return a JSON object with EXACTLY this structure:
{
  "decks": [
    {
      "topic": string (concise Vietnamese topic name, e.g. "Giao tiếp & Đời sống", "Công nghệ & Tự học", "Cảm xúc & Suy ngẫm"),
      "description": string (short 1-sentence Vietnamese summary of this topic deck),
      "cards": [
        {
          "source_card_id": integer (must match the input id),
          "word_en": string (the target English word/phrase/collocation, clean and natural),
          "meaning_vi": string (clear, accurate Vietnamese meaning matching the reading context),
          "example_en": string (the revised/corrected English sentence from the reading passage containing or illustrating this word; if unavailable, write 1 natural sentence),
          "grammar_note": string (concise Vietnamese grammar, collocation, or usage note)
        }
      ]
    }
  ]
}

Rules:
- Every input card MUST be represented in at least one output card.
- Prefer SINGLE WORDS or concise 2-word collocations for "word_en" (e.g., "squeeze", "traffic") rather than full sentences, unless a full grammar pattern requires more words.
- If an input card's "back_en" is a long phrase or sentence containing multiple distinct key/unfamiliar words (for example, "squeeze through the main road traffic"), SPLIT it into separate focused cards (e.g., one card for "squeeze" and one card for "traffic"), each keeping the full phrase/revised sentence in "example_en" and sharing the same "source_card_id".
- Group related cards into 2 to 6 meaningful topics (or 1 topic if there are very few cards).
- CRITICAL EXAMPLE RULE: "example_en" MUST actually contain "word_en" (or its inflected form, e.g. "squeezing" for "squeeze"). First look in "revised_sentence" or "lesson_revised_sentences" for a sentence from the reading passage that genuinely contains "word_en". If NONE of the passage's revised sentences contain "word_en", write 1 natural, concise English example sentence that uses "word_en". NEVER copy an unrelated sentence (such as a title) that does not contain "word_en".
- Output valid JSON only."""


def _extract_json_block(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence:
        cleaned = fence.group(1).strip()
    return json.loads(cleaned)


def _format_provider_error(status_code: int, body_text: str, model: str) -> str:
    msg = ""
    try:
        err = json.loads(body_text).get("error", {})
        msg = err.get("message", "")
    except Exception:
        msg = body_text[:200]

    if status_code == 402:
        return "API Key đã hết credit (402 Payment Required). Hãy kiểm tra billing trên Google AI Studio hoặc dùng key Free tier."
    if status_code == 404:
        return f"Model '{model}' không khả dụng cho API Key này (404). Hãy chọn model khác như gemini-3.1-flash-lite hoặc gemini-3.8-flash."
    if status_code in (429, 503):
        return f"Model '{model}' đang quá tải tạm thời (HTTP {status_code}). Vui lòng thử lại sau vài giây."
    if status_code in (400, 401, 403):
        return f"API Key hoặc cấu hình không hợp lệ (HTTP {status_code}): {msg[:160]}"
    return f"Lỗi gọi AI (HTTP {status_code}): {msg[:160]}"


async def _call_gemini_once(
    client: httpx.AsyncClient,
    model: str,
    api_key: str,
    system_prompt: str,
    user_prompt: str,
    *,
    timeout: float | None = None,
    thinking_level: str | None = None,
) -> dict[str, Any]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    generation_config: dict[str, Any] = {
        "responseMimeType": "application/json",
        "temperature": 0.3,
    }
    if thinking_level and "lite" not in model.lower():
        generation_config["thinkingConfig"] = {"thinkingLevel": thinking_level}
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": generation_config,
    }
    if timeout is not None:
        resp = await client.post(url, json=payload, timeout=timeout)
    else:
        resp = await client.post(url, json=payload)
    if resp.status_code != 200:
        raise httpx.HTTPStatusError(
            _format_provider_error(resp.status_code, resp.text, model),
            request=resp.request,
            response=resp,
        )
    data = resp.json()
    text = data["candidates"][0]["content"]["parts"][0]["text"]
    return _extract_json_block(text)


async def _call_llm_json(
    provider: str,
    model: str,
    api_key: str,
    system_prompt: str,
    user_prompt: str,
    *,
    fast_mode: bool = False,
    request_timeout: float = 90.0,
    total_budget_seconds: float | None = None,
    fallback_override: list[str] | None = None,
    thinking_level: str | None = None,
    return_meta: bool = False,
) -> dict[str, Any]:
    timeout_cfg = httpx.Timeout(request_timeout, connect=min(5.0, request_timeout))
    deadline = (time.monotonic() + total_budget_seconds) if total_budget_seconds else None
    async with httpx.AsyncClient(timeout=timeout_cfg) as client:
        if provider == "gemini":
            fallback_models = fallback_override or [
                "gemini-3.8-flash",
                "gemini-3.6-flash",
                "gemini-3.5-flash",
                "gemini-3.5-flash-lite",
                "gemini-flash-latest",
                "gemini-3.1-flash-lite",
            ]
            candidates = list(dict.fromkeys([m for m in [model.strip(), *fallback_models] if m]))
            primary_model = candidates[0] if candidates else model.strip()
            last_error = "Không thể kết nối tới Gemini API."
            max_attempts = 1 if fast_mode else 2

            for cand in candidates:
                per_call_timeout: float | None = None
                if deadline is not None:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0.5:
                        budget_label = int(round(total_budget_seconds or request_timeout))
                        last_error = f"Hết thời gian chờ phản hồi (<{budget_label}s). Vui lòng thử lại."
                        break
                    per_call_timeout = min(request_timeout, remaining)
                for attempt in range(max_attempts):
                    try:
                        result = await _call_gemini_once(
                            client,
                            cand,
                            api_key,
                            system_prompt,
                            user_prompt,
                            timeout=per_call_timeout,
                            thinking_level=thinking_level,
                        )
                        if return_meta:
                            result["_meta"] = {
                                "model_used": cand,
                                "used_fallback": cand != primary_model,
                                "primary_model": primary_model,
                            }
                        return result
                    except httpx.HTTPStatusError as exc:
                        code = exc.response.status_code
                        last_error = str(exc)
                        if code == 402:
                            raise LlmApiError(last_error) from exc
                        if (
                            code == 400
                            and thinking_level
                            and "thinking" in (exc.response.text or "").lower()
                        ):
                            break  # Try next candidate if model rejects thinkingConfig
                        if not fast_mode and code in (429, 503) and attempt == 0:
                            await asyncio.sleep(1.5)
                            continue
                        if code in (404, 429, 503):
                            break  # Try next fallback model
                        raise LlmApiError(last_error) from exc
                    except httpx.TimeoutException:
                        last_error = f"Model '{cand}' phản hồi quá lâu (timeout)."
                        break  # Chuyển ngay sang model dự phòng nếu timeout thay vì chờ lặp lại 2 lần
                    except Exception as exc:
                        last_error = f"Lỗi xử lý kết quả từ '{cand}': {exc}"
                        break

            raise LlmApiError(last_error)

        if provider == "anthropic":
            url = "https://api.anthropic.com/v1/messages"
            headers = {
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            }
            payload = {
                "model": model,
                "max_tokens": 1800,
                "system": system_prompt,
                "messages": [{"role": "user", "content": user_prompt}],
            }
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code != 200:
                raise LlmApiError(_format_provider_error(resp.status_code, resp.text, model))
            data = resp.json()
            text = data["content"][0]["text"]
            return _extract_json_block(text)

        # Default OpenAI-compatible
        url = "https://api.openai.com/v1/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        payload = {
            "model": model,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.3,
        }
        resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code != 200:
            raise LlmApiError(_format_provider_error(resp.status_code, resp.text, model))
        data = resp.json()
        text = data["choices"][0]["message"]["content"]
        return _extract_json_block(text)


def _offline_scaffolding(vi_text: str) -> dict[str, Any]:
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", vi_text) if s.strip()]
    first_sent = sentences[0] if sentences else vi_text[:120]
    return {
        "topic_and_tone": {
            "domain": "Đời sống & Góc nhìn cá nhân (Chế độ Offline)",
            "register": "reflective",
        },
        "vocab_hints": [
            {
                "vi_phrase": "nhịp sống hằng ngày",
                "en_suggestion": "daily rhythm / everyday routine",
                "pos": "noun phrase",
                "cefr_sense": "B2",
                "collocation_note": "Dùng 'daily rhythm' khi nói về cảm nhận nhịp độ cuộc sống.",
                "example_en": "Stepping away from our daily rhythm helps clear the mind.",
            },
            {
                "vi_phrase": "nhận ra điều quan trọng",
                "en_suggestion": "come to realize what truly matters",
                "pos": "verb phrase",
                "cefr_sense": "B2",
                "collocation_note": "'come to realize' diễn tả quá trình ngộ ra tự nhiên hơn 'realize' đơn thuần.",
                "example_en": "I came to realize what truly matters in life.",
            },
            {
                "vi_phrase": "dành thời gian cho",
                "en_suggestion": "set aside time for / carve out time for",
                "pos": "verb phrase",
                "cefr_sense": "B2",
                "collocation_note": "'carve out time' mang sắc thái chủ động sắp xếp giữa lịch trình bận rộn.",
                "example_en": "Try to carve out time for quiet reflection.",
            },
        ],
        "grammar_hints": [
            {
                "vi_trigger_sentence": first_sent,
                "structure_frame": "When [subject + verb], [main subject] began to [infinitive]...",
                "grammar_point": "Mệnh đề thời gian mở đầu câu",
                "usage_tip": "Hãy giữ thì quá khứ hoặc hiện tại nhất quán xuyên suốt đoạn văn.",
            },
            {
                "vi_trigger_sentence": sentences[-1] if len(sentences) > 1 else first_sent,
                "structure_frame": "Rather than [V-ing], it is worth [V-ing]...",
                "grammar_point": "Cấu trúc đối chiếu 'Rather than'",
                "usage_tip": "Dùng V-ing sau 'Rather than' khi so sánh hai hành động.",
            },
        ],
    }


def _offline_diagnose_round_1(
    vi_text: str, user_draft: str, vocab_hints: list[dict[str, Any]]
) -> dict[str, Any]:
    draft_words = len(user_draft.split())
    vi_words = len(vi_text.split())
    errors: list[dict[str, str]] = []

    if draft_words < max(30, int(vi_words * 0.35)):
        errors.append(
            {
                "span_error": f"Độ dài bản nháp ({draft_words} từ)",
                "category": "Accuracy",
                "severity": "Major",
                "hint_to_fix": "Bản dịch của bạn đang ngắn hơn khá nhiều so với đoạn gốc. Hãy rà lại xem có câu hoặc ý phụ nào bị bỏ sót chưa dịch không?",
            }
        )

    # Check if learner used basic literal words instead of suggested collocations
    lower_draft = user_draft.lower()
    if "thick schedule" in lower_draft or "crowded road" in lower_draft:
        errors.append(
            {
                "span_error": "thick schedule / crowded road",
                "category": "Fluency/Style",
                "severity": "Minor",
                "hint_to_fix": "Cụm từ này có dấu hiệu dịch từng chữ từ tiếng Việt. Hãy xem lại thẻ gợi ý Collocations ở cột trái để chọn tính từ tự nhiên hơn.",
            }
        )

    for hint in vocab_hints[:3]:
        en_opts = [opt.strip().lower() for opt in hint.get("en_suggestion", "").split("/")]
        key_tokens = [tok for tok in en_opts[0].split() if len(tok) > 4] if en_opts else []
        if key_tokens and not any(tok in lower_draft for tok in key_tokens):
            errors.append(
                {
                    "span_error": f"Cách diễn đạt cho '{hint.get('vi_phrase', '')}'",
                    "category": "Fluency/Style",
                    "severity": "Minor",
                    "hint_to_fix": f"Bạn có thể cân nhắc dùng collocation cấp độ {hint.get('cefr_sense', 'B2')} cho ý '{hint.get('vi_phrase', '')}' để câu tự nhiên hơn. Hãy thử tự điều chỉnh lại câu chứa ý này nhé.",
                }
            )

    if not errors:
        errors.append(
            {
                "span_error": "Rà soát mạo từ & thì động từ",
                "category": "Fluency/Style",
                "severity": "Minor",
                "hint_to_fix": "Cấu trúc tổng thể khá ổn! Hãy tự kiểm tra lại một lượt mạo từ (a/an/the), giới từ và sự thống nhất thì của động từ trước khi nộp Lượt 2.",
            }
        )

    return {
        "errors": errors,
        "encouragement": "Bạn đã hoàn thành bản nháp Lượt 1 (chế độ phân tích cục bộ). Hãy tự sửa trực tiếp dựa trên các gợi ý trên rồi nộp Lượt 2 nhé! (Nhập API Key ở Cài đặt để AI chấm sâu từng câu).",
    }


def _offline_evaluate_round_2(
    vi_text: str, user_revision: str, vocab_hints: list[dict[str, Any]]
) -> dict[str, Any]:
    rev_words = len(user_revision.split())
    cards = [
        {
            "front_vi": h.get("vi_phrase", ""),
            "back_en": h.get("en_suggestion", ""),
            "note": h.get("collocation_note", ""),
        }
        for h in vocab_hints[:4]
    ]

    # Polish common literal translation patterns on top of the user's own text
    polished = user_revision.strip()
    replacements = [
        (r"\bthick schedule\b", "packed schedule"),
        (r"\bcrowded road\b", "heavy main-road traffic"),
        (r"\bloud car horn\b", "blaring car horns"),
        (r"\bvery tired\b", "completely drained"),
        (r"\bsurf social media\b", "scroll through social media"),
        (r"\bdoubt about\b", "doubt"),
    ]
    for pattern, repl in replacements:
        polished = re.sub(pattern, repl, polished, flags=re.IGNORECASE)

    if "quán cà phê quen ở góc phố" in vi_text:
        reference = (
            "This morning, I tried leaving home about fifteen minutes earlier than usual to walk through a quiet side alley "
            "instead of squeezing through heavy main-road traffic. Without the traffic jams or blaring car horns, my mind "
            "immediately felt much lighter. Passing my favorite corner café, the rich aroma of freshly roasted coffee made me "
            "stop for a cup to go before continuing my stroll.\n\n"
            "In the past, I used to take pride in always being busy and juggling multiple tasks at once. Looking back, though, "
            "I came home completely drained every night, eating dinner with my family while my eyes were still glued to my phone. "
            "Actually, slowing down a bit isn't about becoming lazy; it's about knowing how to turn down unnecessary social "
            "catch-ups so I can save my energy for the things I truly care about."
        )
    elif "lướt mạng xã hội" in vi_text:
        reference = (
            "Whenever I scroll through social media on a free evening, I keep seeing peers my age showing off promotions, "
            "new cars, or trips abroad. At first, I only meant to browse casually for a bit of motivation. Unexpectedly, the more "
            "I scrolled, the more restless I felt, and I ended up doubting myself even though my day-to-day work was going steadily.\n\n"
            "Later, chatting over coffee with a few older mentors, it finally clicked for me that everyone moves at their own pace. "
            "Those glossy photos online are just a curated highlight reel—nobody shares the sleepless nights or pressure behind the scenes. "
            "Instead of constantly looking at others and stressing myself out, I've been trying to notice my own small weekly wins lately, "
            "and I feel way more at ease."
        )
    else:
        reference = (
            "[Chế độ Offline] Bạn chưa nhập API Key ở tab Cài Đặt nên hệ thống chưa sinh bản dịch mẫu AI cho bài tự nạp này. "
            "Hãy thêm Gemini/Claude/OpenAI API Key ở mục Cài Đặt để nhận bản sửa chi tiết và bản dịch mẫu tự nhiên theo từng câu."
        )

    return {
        "remaining_errors": [],
        "score": {
            "accuracy_score": 88 if rev_words >= 80 else 75,
            "fluency_score": 85 if rev_words >= 80 else 72,
            "major_count": 0,
            "minor_count": 1 if rev_words < 80 else 0,
            "summary": "Bạn đã hoàn thành chu trình D2R! Hãy đối chiếu bản AI trau chuốt từ bài viết của bạn và bản dịch mẫu bên dưới.",
        },
        "native_polish": polished,
        "reference_translation": reference,
        "anki_cards": cards,
    }


def _filter_known_vocab_hints(
    vocab_hints: list[dict[str, Any]], known_terms: list[str] | None
) -> list[dict[str, Any]]:
    if not known_terms or not isinstance(vocab_hints, list):
        return vocab_hints if isinstance(vocab_hints, list) else []
    known_norm = {t.strip().lower() for t in known_terms if t and t.strip()}
    if not known_norm:
        return vocab_hints
    filtered: list[dict[str, Any]] = []
    for hint in vocab_hints:
        if not isinstance(hint, dict):
            continue
        raw_en = str(hint.get("en_suggestion") or "").strip().lower()
        if raw_en in known_norm:
            continue
        # Also drop when every slash-separated variant is marked known
        parts = [p.strip().lower() for p in raw_en.split("/") if p.strip()]
        if parts and all(p in known_norm for p in parts):
            continue
        filtered.append(hint)
    return filtered


async def generate_scaffolding(
    vi_text: str, config: dict[str, str], known_terms: list[str] | None = None
) -> dict[str, Any]:
    api_key = config.get("api_key", "").strip()
    if not api_key:
        data = _offline_scaffolding(vi_text)
        data["vocab_hints"] = _filter_known_vocab_hints(data.get("vocab_hints", []), known_terms)
        return data
    provider = config.get("provider", "gemini")
    model = config.get("step1_model", "gemini-3.5-flash-lite")
    prompt = f"Vietnamese passage:\n\n{vi_text}"
    if known_terms:
        trimmed = [t.strip() for t in known_terms if t and t.strip()][:80]
        if trimmed:
            prompt += (
                "\n\nKnown vocabulary to EXCLUDE from vocab_hints "
                "(do NOT suggest these words/phrases because the learner already knows them):\n"
                + ", ".join(trimmed)
            )
    data = await _call_llm_json(
        provider,
        model,
        api_key,
        SCAFFOLD_SYSTEM_PROMPT,
        prompt,
    )
    # Enforce no hidden_reference
    data.pop("hidden_reference", None)
    data["vocab_hints"] = _filter_known_vocab_hints(data.get("vocab_hints", []), known_terms)
    return data


async def diagnose_round_1(
    vi_text: str, user_draft: str, vocab_hints: list[dict[str, Any]], config: dict[str, str]
) -> dict[str, Any]:
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_diagnose_round_1(vi_text, user_draft, vocab_hints)
    provider = config.get("provider", "gemini")
    configured_model = (config.get("step2_model") or "").strip()
    if provider == "gemini":
        primary_model = configured_model or "gemini-3.8-flash"
        grading_fallbacks = [
            primary_model,
            "gemini-3.1-flash-lite",
            "gemini-flash-lite-latest",
        ]
        req_timeout = 18.0
        thinking_level: str | None = "low"
    else:
        primary_model = configured_model or "gemini-3.8-flash"
        grading_fallbacks = None
        req_timeout = 25.0
        thinking_level = None
    prompt = f"Vietnamese source:\n{vi_text}\n\nLearner's Round 1 Draft:\n{user_draft}"
    data = await _call_llm_json(
        provider,
        primary_model,
        api_key,
        ROUND1_SYSTEM_PROMPT,
        prompt,
        fast_mode=True,
        request_timeout=req_timeout,
        total_budget_seconds=27.0,
        fallback_override=grading_fallbacks,
        thinking_level=thinking_level,
        return_meta=(provider == "gemini"),
    )
    meta = data.pop("_meta", None)
    if meta:
        data["model_used"] = meta["model_used"]
        data["used_fallback"] = bool(meta["used_fallback"])
    else:
        data["used_fallback"] = False
    return data


async def evaluate_round_2(
    vi_text: str,
    user_revision: str,
    prev_errors: list[dict[str, Any]],
    vocab_hints: list[dict[str, Any]],
    config: dict[str, str],
) -> dict[str, Any]:
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_evaluate_round_2(vi_text, user_revision, vocab_hints)
    provider = config.get("provider", "gemini")
    configured_model = (config.get("step2_model") or "").strip()
    if provider == "gemini":
        primary_model = configured_model or "gemini-3.8-flash"
        grading_fallbacks = [
            primary_model,
            "gemini-3.1-flash-lite",
            "gemini-flash-lite-latest",
        ]
        req_timeout = 18.0
        thinking_level: str | None = "low"
    else:
        primary_model = configured_model or "gemini-3.8-flash"
        grading_fallbacks = None
        req_timeout = 25.0
        thinking_level = None
    prompt = (
        f"Vietnamese source:\n{vi_text}\n\n"
        f"Previous Round 1 MQM Errors:\n{json.dumps(prev_errors, ensure_ascii=False)}\n\n"
        f"Learner's Round 2 Revision:\n{user_revision}"
    )
    data = await _call_llm_json(
        provider,
        primary_model,
        api_key,
        ROUND2_SYSTEM_PROMPT,
        prompt,
        fast_mode=True,
        request_timeout=req_timeout,
        total_budget_seconds=27.0,
        fallback_override=grading_fallbacks,
        thinking_level=thinking_level,
        return_meta=(provider == "gemini"),
    )
    meta = data.pop("_meta", None)
    if meta:
        data["model_used"] = meta["model_used"]
        data["used_fallback"] = bool(meta["used_fallback"])
    else:
        data["used_fallback"] = False
    data.setdefault("native_polish", "")
    data.setdefault("reference_translation", "")
    return data


def _offline_group_flashcards_by_topic(items: list[dict[str, Any]]) -> dict[str, Any]:
    grouped: dict[str, list[dict[str, Any]]] = {}
    for item in items:
        topic = (item.get("topic_domain") or item.get("lesson_title") or "Từ vựng tổng hợp").strip()
        grouped.setdefault(topic, []).append(
            {
                "source_card_id": item["id"],
                "word_en": item.get("back_en", "").strip(),
                "meaning_vi": item.get("front_vi", "").strip(),
                "example_en": (item.get("revised_sentence") or "").strip(),
                "grammar_note": (item.get("note") or "Cụm từ rút ra từ bài luyện dịch.").strip(),
                "lesson_title": item.get("lesson_title", ""),
            }
        )
    decks = [
        {
            "topic": topic,
            "description": f"Bộ từ vựng gom từ bài đọc chủ đề {topic}.",
            "cards": cards,
        }
        for topic, cards in grouped.items()
    ]
    return {"decks": decks}


async def group_flashcards_by_topic(
    items: list[dict[str, Any]], config: dict[str, str]
) -> dict[str, Any]:
    if not items:
        return {"decks": []}
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_group_flashcards_by_topic(items)

    provider = config.get("provider", "gemini")
    model = config.get("step2_model", "gemini-3.8-flash")
    prompt = f"Saved flashcards with reading context:\n{json.dumps(items, ensure_ascii=False)}"
    data = await _call_llm_json(provider, model, api_key, TOPIC_GROUP_SYSTEM_PROMPT, prompt)

    by_id = {item["id"]: item for item in items}
    decks = data.get("decks", []) or []
    for deck in decks:
        for card in deck.get("cards", []):
            src = by_id.get(card.get("source_card_id"))
            if src:
                card["lesson_title"] = src.get("lesson_title", "")
    return {"decks": decks}


VOCAB_EXPLAIN_SYSTEM_PROMPT = """You are an English-Vietnamese dictionary & translation assistant.
Given an English word or phrase (`term`), the English sentence it appears in (`english_sentence`), and optionally the Vietnamese source passage (`vietnamese_context`), return STRICT JSON with:
- "meaning_vi": concise, natural Vietnamese meaning of `term` specifically in this sentence's context (2 to 8 words, no fluff).
- "pos": concise Vietnamese part-of-speech label (e.g. "danh từ", "động từ", "tính từ", "trạng từ", "cụm động từ", "cụm danh từ", "cụm từ").
- "note": brief Vietnamese usage/collocation/grammar note (1 short sentence, <= 120 chars).
Return ONLY valid JSON."""


async def explain_vocab_in_context(
    term: str,
    english_sentence: str,
    vietnamese_context: str,
    config: dict[str, str],
) -> dict[str, Any]:
    clean_term = term.strip()
    clean_sentence = english_sentence.strip()
    if not clean_term:
        return {"meaning_vi": "", "pos": "", "note": ""}

    fallback_note = f"VD: {clean_sentence}" if clean_sentence else ""
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return {"meaning_vi": "", "pos": "", "note": fallback_note, "offline": True}

    provider = config.get("provider", "gemini")
    model = config.get("step1_model", "gemini-3.5-flash-lite")
    user_prompt = json.dumps(
        {
            "term": clean_term,
            "english_sentence": clean_sentence,
            "vietnamese_context": vietnamese_context.strip()[:1200],
        },
        ensure_ascii=False,
    )
    try:
        data = await _call_llm_json(provider, model, api_key, VOCAB_EXPLAIN_SYSTEM_PROMPT, user_prompt)
        meaning_vi = str(data.get("meaning_vi", "") or "").strip()
        pos = str(data.get("pos", "") or "").strip()
        ai_note = str(data.get("note", "") or "").strip()
        if clean_sentence and ai_note:
            combined_note = f"{ai_note} | VD: {clean_sentence}"
        elif clean_sentence:
            combined_note = fallback_note
        else:
            combined_note = ai_note
        return {"meaning_vi": meaning_vi, "pos": pos, "note": combined_note, "offline": False}
    except Exception:
        return {"meaning_vi": "", "pos": "", "note": fallback_note, "offline": True}


TRANSLATE_SYSTEM_PROMPT = """You are an expert bilingual English-Vietnamese translator and language tutor.
Translate the user's text from `source_lang` ("en" or "vi") to `target_lang` ("vi" or "en") matching the requested `tone` ("Tự nhiên", "Giao tiếp", "Trang trọng", or "Học thuật").

Return STRICT JSON with this exact structure:
{
  "translated_text": string (accurate, natural translation in target_lang matching the requested tone),
  "nuance_note": string (1 to 2 concise sentences in Vietnamese explaining key phrasing choices, tone/register nuances, or grammar tips for learners),
  "key_vocab": [
    {
      "term": string (notable English word or short 2-3 word collocation from the source or translated English text),
      "ipa": string (IPA pronunciation for the English term, e.g. "/ˈtʃɪli/"),
      "pos": string (Vietnamese part-of-speech label, e.g. "tính từ", "cụm động từ", "danh từ"),
      "meaning_vi": string (concise Vietnamese meaning in this context),
      "example_en": string (short natural English example sentence using `term`)
    }
  ]
}

Rules:
- Extract 2 to 4 useful `key_vocab` items when the text has notable English words/phrases (or fewer for very short inputs like single words).
- Always provide `term` in English and `meaning_vi` in Vietnamese regardless of translation direction.
- Output valid JSON only."""


def _offline_translate_text(
    text: str, source_lang: str, target_lang: str, tone: str
) -> dict[str, Any]:
    direction_label = "Anh → Việt" if source_lang == "en" else "Việt → Anh"
    return {
        "translated_text": (
            f"[Chế độ Offline — chưa cấu hình API Key]\n"
            f"Nội dung ({direction_label}, sắc thái {tone}):\n{text.strip()}"
        ),
        "nuance_note": (
            "Bạn đang ở chế độ Offline nên chưa thể gọi AI dịch thuật. "
            "Hãy vào mục Cài Đặt để nhập Gemini/OpenAI/Anthropic API Key để kích hoạt dịch tức thì kèm phân tích từ vựng."
        ),
        "key_vocab": [],
        "offline": True,
    }


async def translate_text(
    text: str,
    source_lang: str,
    target_lang: str,
    tone: str,
    config: dict[str, str],
) -> dict[str, Any]:
    clean_text = text.strip()
    if not clean_text:
        return {"translated_text": "", "nuance_note": "", "key_vocab": [], "offline": False}

    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_translate_text(clean_text, source_lang, target_lang, tone)

    provider = config.get("provider", "gemini")
    configured_model = (config.get("step1_model") or "").strip()
    if provider == "gemini":
        # Prioritize ultra-fast lite models so translation finishes well under 10s
        model = "gemini-flash-lite-latest"
        fast_fallbacks = [
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            configured_model,
            "gemini-3.5-flash-lite",
        ]
    else:
        model = configured_model or "gemini-flash-lite-latest"
        fast_fallbacks = None

    user_prompt = json.dumps(
        {
            "source_lang": source_lang,
            "target_lang": target_lang,
            "tone": tone,
            "text": clean_text,
        },
        ensure_ascii=False,
    )
    data = await _call_llm_json(
        provider,
        model,
        api_key,
        TRANSLATE_SYSTEM_PROMPT,
        user_prompt,
        fast_mode=True,
        request_timeout=6.0,
        total_budget_seconds=9.0,
        fallback_override=fast_fallbacks,
    )
    vocab_raw = data.get("key_vocab")
    key_vocab = vocab_raw if isinstance(vocab_raw, list) else []
    return {
        "translated_text": str(data.get("translated_text", "") or "").strip(),
        "nuance_note": str(data.get("nuance_note", "") or "").strip(),
        "key_vocab": key_vocab[:5],
        "offline": False,
    }


SPEAKING_REPLY_SYSTEM_PROMPT = """You are a warm, upbeat, and encouraging English speaking partner for a Vietnamese learner.
Adjust vocabulary and sentence complexity to the requested CEFR level (A2-B1, B2, or C1).
Keep the conversation natural, fun, and focused on the chosen topic.

Return a flat JSON object with EXACTLY these 2 keys:
{
  "reply_en": string (natural spoken English, 1 to 3 concise sentences, ending with a friendly follow-up question to keep the learner talking),
  "reply_vi_hint": string (short natural Vietnamese translation of reply_en so the learner can peek if stuck)
}

Rules:
- Never lecture or correct grammar inside reply_en (detailed evaluation happens separately every 3 turns).
- If mode is "opening", greet the learner warmly and ask an inviting first question about the topic.
- Output valid JSON only."""


SPEAKING_EVAL_SYSTEM_PROMPT = """You are an encouraging English speaking coach evaluating a Vietnamese learner's recent batch of spoken turns (3, 5, or 7 turns).
Analyze accuracy, vocabulary range, naturalness, and fluency based on the conversation context and target CEFR level.

Return a flat JSON object with EXACTLY this structure:
{
  "grammar_score": integer (0-100),
  "vocab_score": integer (0-100),
  "fluency_score": integer (0-100),
  "summary_vi": string (concise, motivating Vietnamese feedback summarizing strengths and 1-2 main things to improve),
  "sentence_feedback": [
    {
      "user_said": string (exact learner turn),
      "better_version": string (natural, polished English phrasing keeping the learner's meaning),
      "tip_vi": string (short Vietnamese explanation of what improved or a grammar/vocab tip)
    }
  ],
  "key_phrases": [
    {
      "phrase_en": string (useful English phrase/collocation from the better versions or topic, concise 2-5 words),
      "meaning_vi": string (clear Vietnamese meaning),
      "example_en": string (one short natural English example sentence using phrase_en)
    }
  ]
}

Rules:
- Provide one sentence_feedback entry for each of the learner's recent turns.
- Provide 2 to 4 useful key_phrases ready to save as flashcards.
- Output valid JSON only."""


def _offline_speaking_reply(topic: str, level: str, user_message: str) -> dict[str, Any]:
    if not user_message.strip():
        return {
            "reply_en": (
                f"Hi there! Let's practice speaking about {topic} at level {level}. "
                "To start off, what is the first thing that comes to your mind about this topic?"
            ),
            "reply_vi_hint": (
                f"Chào bạn! Hãy cùng luyện nói về chủ đề {topic} ở mức {level} nhé. "
                "Để bắt đầu, điều đầu tiên bạn nghĩ đến về chủ đề này là gì?"
            ),
            "offline": True,
        }
    return {
        "reply_en": (
            "That's really interesting! Thanks for sharing that with me. "
            "Could you tell me a bit more about how you feel about it or give an example?"
        ),
        "reply_vi_hint": (
            "Nghe thú vị thật đấy! Cảm ơn bạn đã chia sẻ. "
            "Bạn có thể kể thêm một chút về cảm nhận của bạn hoặc cho một ví dụ không?"
        ),
        "offline": True,
    }


def _offline_speaking_eval(turns: list[str]) -> dict[str, Any]:
    feedback = [
        {
            "user_said": t,
            "better_version": t,
            "tip_vi": "Chế độ Offline: hãy cấu hình Gemini API Key trong Cài Đặt để AI sửa chi tiết ngữ pháp và từ vựng.",
        }
        for t in turns
    ]
    return {
        "grammar_score": 80,
        "vocab_score": 78,
        "fluency_score": 82,
        "summary_vi": f"Bạn đã hoàn thành {len(turns)} lượt nói liên tiếp rất tốt! (Chế độ Offline chưa có chấm điểm chi tiết từ AI.)",
        "sentence_feedback": feedback,
        "key_phrases": [
            {
                "phrase_en": "come to mind",
                "meaning_vi": "nảy ra trong đầu",
                "example_en": "The first thing that comes to mind is my morning coffee.",
            }
        ],
        "offline": True,
    }


async def generate_speaking_reply(
    topic: str,
    level: str,
    history: list[dict[str, str]],
    user_message: str,
    config: dict[str, str],
) -> dict[str, Any]:
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_speaking_reply(topic, level, user_message)

    provider = config.get("provider", "gemini")
    configured_model = (config.get("step1_model") or "").strip()
    if provider == "gemini":
        model = "gemini-flash-lite-latest"
        fast_fallbacks = [
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            configured_model,
            "gemini-3.5-flash-lite",
        ]
    else:
        model = configured_model or "gemini-flash-lite-latest"
        fast_fallbacks = None

    recent = history[-8:] if history else []
    mode = "opening" if not user_message.strip() else "reply"
    user_prompt = json.dumps(
        {
            "mode": mode,
            "topic": topic,
            "level": level,
            "recent_conversation": recent,
            "latest_user_message": user_message.strip(),
        },
        ensure_ascii=False,
    )
    data = await _call_llm_json(
        provider,
        model,
        api_key,
        SPEAKING_REPLY_SYSTEM_PROMPT,
        user_prompt,
        fast_mode=True,
        request_timeout=7.0,
        total_budget_seconds=11.0,
        fallback_override=fast_fallbacks,
    )
    return {
        "reply_en": str(data.get("reply_en") or "").strip()
        or _offline_speaking_reply(topic, level, user_message)["reply_en"],
        "reply_vi_hint": str(data.get("reply_vi_hint") or "").strip(),
        "offline": False,
    }


async def evaluate_speaking_batch(
    topic: str,
    level: str,
    recent_turns: list[str],
    conversation_context: list[dict[str, str]],
    config: dict[str, str],
) -> dict[str, Any]:
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_speaking_eval(recent_turns)

    provider = config.get("provider", "gemini")
    configured_model = (config.get("step2_model") or "").strip()
    if provider == "gemini":
        primary_model = configured_model or "gemini-3.8-flash"
        eval_fallbacks = [
            primary_model,
            "gemini-3.1-flash-lite",
            "gemini-flash-lite-latest",
        ]
        req_timeout = 15.0
        thinking_level: str | None = "low"
    else:
        primary_model = configured_model or "gemini-3.8-flash"
        eval_fallbacks = None
        req_timeout = 22.0
        thinking_level = None

    user_prompt = json.dumps(
        {
            "topic": topic,
            "level": level,
            "turn_count": len(recent_turns),
            "recent_user_turns": recent_turns,
            "conversation_context": conversation_context[-14:],
        },
        ensure_ascii=False,
    )
    data = await _call_llm_json(
        provider,
        primary_model,
        api_key,
        SPEAKING_EVAL_SYSTEM_PROMPT,
        user_prompt,
        fast_mode=True,
        request_timeout=req_timeout,
        total_budget_seconds=25.0,
        fallback_override=eval_fallbacks,
        thinking_level=thinking_level,
    )

    def _clamp_score(val: Any, fallback: int = 80) -> int:
        try:
            return max(0, min(100, int(val)))
        except Exception:
            return fallback

    fb = data.get("sentence_feedback")
    phrases = data.get("key_phrases")
    return {
        "grammar_score": _clamp_score(data.get("grammar_score")),
        "vocab_score": _clamp_score(data.get("vocab_score")),
        "fluency_score": _clamp_score(data.get("fluency_score")),
        "summary_vi": str(data.get("summary_vi") or "").strip(),
        "sentence_feedback": fb if isinstance(fb, list) else [],
        "key_phrases": phrases[:5] if isinstance(phrases, list) else [],
        "offline": False,
    }


ERROR_PATTERNS_SYSTEM_PROMPT = """You are an expert Vietnamese-to-English translation coach analyzing a learner's recurring MQM error log.
Cluster the provided MQM errors into 3 to 5 distinct "fossilized error patterns" that the learner repeats most often.

Return valid JSON only with EXACTLY this structure:
{
  "summary_vi": string (1-2 concise Vietnamese sentences summarizing the learner's biggest blind spots),
  "patterns": [
    {
      "id": string (short snake_case slug, e.g. "articles_missing", "literal_translation", "preposition_choice", "tense_consistency"),
      "title_vi": string (concise Vietnamese pattern title),
      "category": "Accuracy" | "Fluency/Style",
      "severity": "Major" | "Minor",
      "count": integer (estimated number of errors belonging to this cluster, >= 1),
      "explanation_vi": string (brief Vietnamese explanation of why Vietnamese learners commonly make this mistake),
      "fix_rule_vi": string (one memorable action rule in Vietnamese to fix it),
      "examples": array of 1 to 3 short strings taken from the input span_error values
    }
  ]
}"""


TARGETED_DRILL_SYSTEM_PROMPT = """You are an expert Vietnamese-to-English translation drill designer.
Given 1 to 2 recurring error patterns of a Vietnamese learner, generate short, natural, everyday Vietnamese sentences (15-30 words each) specifically crafted to test and fix those exact weaknesses.

Return valid JSON only with EXACTLY this structure:
{
  "focus_patterns": array of strings (titles of the targeted patterns),
  "items": [
    {
      "id": integer (1..N),
      "vi_sentence": string (natural everyday Vietnamese sentence, 15-30 words),
      "target_pattern": string (exact pattern title this sentence targets),
      "hint_vi": string (very light Vietnamese cue without giving away the English answer)
    }
  ]
}"""


GRADE_DRILL_SYSTEM_PROMPT = """You are a concise Vietnamese-to-English drill grader.
Grade each learner translation against its Vietnamese sentence and targeted error pattern.

Return valid JSON only with EXACTLY this structure:
{
  "overall_score": integer (0-100),
  "summary_vi": string (1-2 concise Vietnamese sentences evaluating the drill performance),
  "results": [
    {
      "vi_sentence": string,
      "user_translation": string,
      "passed": boolean (true if score >= 75 and the targeted error was avoided),
      "score": integer (0-100),
      "better_version": string (a natural idiomatic English version),
      "feedback_vi": string (concise Vietnamese feedback focusing on the targeted pattern)
    }
  ]
}"""


RETRANSLATION_EVAL_SYSTEM_PROMPT = """You are a D2R spaced-retrieval translation coach.
The learner is re-translating a Vietnamese sentence WITHOUT hints after 3, 7, or 21 days because they previously made a Major error on it.
Compare their NEW translation against the Vietnamese source, their OLD translation, the previous Native Polish, and their OLD errors.

Return valid JSON only with EXACTLY this structure:
{
  "accuracy_score": integer (0-100),
  "fluency_score": integer (0-100),
  "improved": boolean (true if meaningfully improved or resolved old Major errors),
  "fixed_old_errors_vi": string (concise Vietnamese praise/explanation of which old errors were fixed or still present),
  "remaining_feedback_vi": string (concise Vietnamese tip for anything that can still be polished),
  "native_polish": string (polished idiomatic version based on the learner's new translation)
}"""


def _offline_analyze_error_patterns(errors: list[dict[str, Any]]) -> dict[str, Any]:
    buckets: dict[str, dict[str, Any]] = {}

    def _add(pid: str, title: str, cat: str, sev: str, expl: str, rule: str, span: str) -> None:
        if pid not in buckets:
            buckets[pid] = {
                "id": pid,
                "title_vi": title,
                "category": cat,
                "severity": sev,
                "count": 0,
                "explanation_vi": expl,
                "fix_rule_vi": rule,
                "examples": [],
            }
        buckets[pid]["count"] += 1
        if span and span not in buckets[pid]["examples"] and len(buckets[pid]["examples"]) < 3:
            buckets[pid]["examples"].append(span)

    for e in errors:
        span = str(e.get("span_error") or "").strip()
        hint = str(e.get("hint_to_fix") or "").lower()
        cat = str(e.get("category") or "Fluency/Style")
        sev = str(e.get("severity") or "Minor")
        text = f"{span.lower()} {hint}"

        if any(k in text for k in ("mạo từ", "a/an/the", "article")):
            _add(
                "articles_usage",
                "Thiếu hoặc dùng sai mạo từ (a/an/the)",
                "Fluency/Style",
                sev,
                "Tiếng Việt không có mạo từ bắt buộc nên người học dễ bỏ quên trước danh từ đếm được số ít.",
                "Kiểm tra mọi danh từ đếm được số ít: đã có a/an/the hoặc từ hạn định chưa?",
                span,
            )
        elif any(k in text for k in ("giới từ", "preposition", "in/on/at")):
            _add(
                "preposition_choice",
                "Nhầm giới từ và cụm động từ",
                "Fluency/Style",
                sev,
                "Giới từ tiếng Anh thường đi cố định theo cụm (collocation) chứ không dịch thẳng từ tiếng Việt.",
                "Học động từ/tính từ luôn kèm giới từ đi sau (ví dụ: depend on, focus on).",
                span,
            )
        elif any(k in text for k in ("thì ", "tense", "quá khứ", "hiện tại", "động từ")):
            _add(
                "tense_consistency",
                "Chưa nhất quán thì động từ",
                "Accuracy",
                sev,
                "Tiếng Việt không biến đổi hình thái động từ theo thời gian nên dễ quên chia thì.",
                "Xác định mốc thời gian của cả đoạn trước khi viết rồi giữ nguyên thì xuyên suốt.",
                span,
            )
        elif "accuracy" in cat.lower() or sev.lower() == "major":
            _add(
                "meaning_accuracy",
                "Dịch thiếu ý hoặc lệch sắc thái nghĩa",
                "Accuracy",
                "Major",
                "Một số mệnh đề hoặc ý phụ bị rút gọn quá mức làm thay đổi thông điệp gốc.",
                "Đếm đủ các ý chính trong câu tiếng Việt trước khi gọt cho câu tiếng Anh gọn lại.",
                span,
            )
        else:
            _add(
                "literal_collocation",
                "Dịch từng chữ / Collocation chưa tự nhiên",
                "Fluency/Style",
                "Minor",
                "Thói quen dịch sát từng từ tiếng Việt dễ tạo cụm từ lạ tai với người bản xứ.",
                "Ưu tiên cụm động từ/tính từ quen thuộc (collocations) thay vì ghép từng từ đơn.",
                span,
            )

    patterns = sorted(buckets.values(), key=lambda x: x["count"], reverse=True)[:5]
    if not patterns:
        return {
            "summary_vi": "Chưa có đủ dữ liệu lỗi để phân cụm. Hãy hoàn thành thêm vài bài dịch nhé!",
            "patterns": [],
            "offline": True,
        }
    top_title = patterns[0]["title_vi"]
    return {
        "summary_vi": f"Nhóm lỗi lặp lại nhiều nhất hiện tại là '{top_title}' ({patterns[0]['count']} lần). Hãy luyện tập Drill vá lỗi để khắc phục triệt để.",
        "patterns": patterns,
        "offline": True,
    }


async def analyze_error_patterns(
    errors: list[dict[str, Any]], config: dict[str, str]
) -> dict[str, Any]:
    if not errors:
        return {
            "summary_vi": "Chưa có dữ liệu lỗi nào được ghi nhận. Hãy nộp ít nhất 1 bài dịch để AI phân tích.",
            "patterns": [],
            "offline": True,
        }
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_analyze_error_patterns(errors)
    provider = config.get("provider", "gemini")
    model = config.get("step2_model") or config.get("step1_model") or "gemini-3.8-flash"
    payload_text = json.dumps(errors[:40], ensure_ascii=False)
    try:
        data = await _call_llm_json(
            provider,
            model,
            api_key,
            ERROR_PATTERNS_SYSTEM_PROMPT,
            f"Learner MQM errors ({len(errors[:40])} entries):\n{payload_text}",
            fast_mode=True,
            request_timeout=22.0,
            total_budget_seconds=30.0,
        )
        patterns = data.get("patterns") if isinstance(data.get("patterns"), list) else []
        return {
            "summary_vi": str(data.get("summary_vi") or "").strip(),
            "patterns": patterns[:5],
            "offline": False,
        }
    except Exception:
        return _offline_analyze_error_patterns(errors)


def _offline_generate_targeted_drill(
    patterns: list[dict[str, Any]], count: int = 4
) -> dict[str, Any]:
    sample_bank = [
        (
            "Sáng nay tôi cố tình dậy sớm hơn thường lệ để đi bộ qua công viên yên tĩnh trước khi bắt đầu ngày làm việc.",
            "Chú ý thì quá khứ và collocation cho 'công viên yên tĩnh' / 'bắt đầu ngày làm việc'.",
        ),
        (
            "Thay vì cứ so sánh bản thân với người khác trên mạng xã hội, tôi đang tập chú ý vào những tiến bộ nhỏ mỗi tuần.",
            "Chú ý giới từ đi với 'so sánh', 'chú ý vào' và cấu trúc 'Instead of + V-ing'.",
        ),
        (
            "Dù lịch trình khá bận rộn, anh ấy vẫn luôn dành thời gian ăn tối cùng gia đình và lắng nghe mọi người chia sẻ.",
            "Chú ý cách diễn đạt 'lịch trình bận rộn' và 'dành thời gian' sao cho tự nhiên.",
        ),
        (
            "Khi mới chuyển đến thành phố lớn, tôi mất gần ba tháng để làm quen với nhịp sống nhanh và thời tiết thất thường.",
            "Chú ý cấu trúc 'It took me + thời gian + to V' và giới từ của 'get used to'.",
        ),
        (
            "Một cuộc trò chuyện thẳng thắn với người bạn thân giúp tôi nhận ra rằng mình đã tự tạo quá nhiều áp lực cho bản thân.",
            "Chú ý mạo từ cho danh từ đếm được số ít và cách diễn đạt 'tự tạo áp lực'.",
        ),
    ]
    focus = [str(p.get("title_vi") or "Lỗi thường gặp") for p in patterns[:2]]
    if not focus:
        focus = ["Độ chính xác & Collocation tự nhiên"]
    items = []
    n = max(3, min(5, int(count or 4)))
    for i in range(n):
        vi_sent, hint = sample_bank[i % len(sample_bank)]
        items.append(
            {
                "id": i + 1,
                "vi_sentence": vi_sent,
                "target_pattern": focus[i % len(focus)],
                "hint_vi": hint,
            }
        )
    return {"focus_patterns": focus, "items": items, "offline": True}


async def generate_targeted_drill(
    patterns: list[dict[str, Any]], config: dict[str, str], count: int = 4
) -> dict[str, Any]:
    n = max(3, min(5, int(count or 4)))
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_generate_targeted_drill(patterns, n)
    provider = config.get("provider", "gemini")
    model = config.get("step1_model") or "gemini-3.1-flash-lite"
    prompt = json.dumps(
        {
            "count": n,
            "target_patterns": patterns[:2],
        },
        ensure_ascii=False,
    )
    try:
        data = await _call_llm_json(
            provider,
            model,
            api_key,
            TARGETED_DRILL_SYSTEM_PROMPT,
            prompt,
            fast_mode=True,
            request_timeout=20.0,
            total_budget_seconds=28.0,
        )
        items = data.get("items") if isinstance(data.get("items"), list) else []
        if not items:
            return _offline_generate_targeted_drill(patterns, n)
        focus = data.get("focus_patterns") if isinstance(data.get("focus_patterns"), list) else []
        return {"focus_patterns": focus, "items": items[:n], "offline": False}
    except Exception:
        return _offline_generate_targeted_drill(patterns, n)


def _offline_grade_targeted_drill(items: list[dict[str, Any]]) -> dict[str, Any]:
    results = []
    scores = []
    for item in items:
        ut = str(item.get("user_translation") or "").strip()
        wc = len(ut.split())
        score = 84 if wc >= 8 else (68 if wc >= 4 else 45)
        passed = score >= 75
        scores.append(score)
        results.append(
            {
                "vi_sentence": str(item.get("vi_sentence") or ""),
                "user_translation": ut,
                "passed": passed,
                "score": score,
                "better_version": ut or "(Chưa nhập bản dịch)",
                "feedback_vi": (
                    "Bản dịch đủ ý và độ dài tốt (chế độ Offline). Hãy kiểm tra lại mạo từ, giới từ và thì động từ."
                    if passed
                    else "Câu dịch còn hơi ngắn hoặc thiếu ý. Hãy viết đủ chủ ngữ, động từ và các chi tiết chính nhé."
                ),
            }
        )
    overall = round(sum(scores) / len(scores)) if scores else 0
    return {
        "overall_score": overall,
        "summary_vi": f"Bạn đạt {overall}/100 điểm trong bài Drill vá lỗi (chế độ Offline).",
        "results": results,
        "offline": True,
    }


async def grade_targeted_drill(
    items: list[dict[str, Any]], config: dict[str, str]
) -> dict[str, Any]:
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_grade_targeted_drill(items)
    provider = config.get("provider", "gemini")
    model = config.get("step2_model") or config.get("step1_model") or "gemini-3.8-flash"
    prompt = json.dumps({"items": items}, ensure_ascii=False)
    try:
        data = await _call_llm_json(
            provider,
            model,
            api_key,
            GRADE_DRILL_SYSTEM_PROMPT,
            prompt,
            fast_mode=True,
            request_timeout=22.0,
            total_budget_seconds=30.0,
        )
        results = data.get("results") if isinstance(data.get("results"), list) else []
        if not results:
            return _offline_grade_targeted_drill(items)
        return {
            "overall_score": max(0, min(100, int(data.get("overall_score") or 0))),
            "summary_vi": str(data.get("summary_vi") or "").strip(),
            "results": results,
            "offline": False,
        }
    except Exception:
        return _offline_grade_targeted_drill(items)


def _offline_evaluate_retranslation(
    source_vi: str,
    new_translation: str,
    original_translation: str,
    original_native_polish: str,
) -> dict[str, Any]:
    new_wc = len(new_translation.split())
    improved = new_wc >= max(4, int(len(source_vi.split()) * 0.4))
    acc = 85 if improved else 62
    flu = 82 if improved else 60
    return {
        "accuracy_score": acc,
        "fluency_score": flu,
        "improved": improved,
        "fixed_old_errors_vi": (
            "Bạn đã diễn đạt đầy đủ ý mà không cần gợi ý (chế độ Offline). Hãy đối chiếu từng từ với bản cũ và Native Polish để tự kiểm chứng."
            if improved
            else "Bản dịch lại còn hơi ngắn so với câu gốc. Thử bổ sung đầy đủ các chi tiết trước khi nâng mốc ôn nhé."
        ),
        "remaining_feedback_vi": "So sánh diff giữa bản dịch cũ và bản mới để giữ lại các collocation tự nhiên.",
        "native_polish": original_native_polish or new_translation.strip(),
        "offline": True,
    }


async def evaluate_retranslation(
    source_vi: str,
    new_translation: str,
    original_translation: str,
    original_native_polish: str,
    original_errors: list[dict[str, Any]],
    config: dict[str, str],
) -> dict[str, Any]:
    api_key = config.get("api_key", "").strip()
    if not api_key:
        return _offline_evaluate_retranslation(
            source_vi, new_translation, original_translation, original_native_polish
        )
    provider = config.get("provider", "gemini")
    model = config.get("step2_model") or config.get("step1_model") or "gemini-3.8-flash"
    prompt = json.dumps(
        {
            "source_vi": source_vi,
            "old_translation": original_translation,
            "old_native_polish": original_native_polish,
            "old_errors": original_errors[:8],
            "new_translation_no_hints": new_translation,
        },
        ensure_ascii=False,
    )
    try:
        data = await _call_llm_json(
            provider,
            model,
            api_key,
            RETRANSLATION_EVAL_SYSTEM_PROMPT,
            prompt,
            fast_mode=True,
            request_timeout=20.0,
            total_budget_seconds=28.0,
        )
        return {
            "accuracy_score": max(0, min(100, int(data.get("accuracy_score") or 75))),
            "fluency_score": max(0, min(100, int(data.get("fluency_score") or 75))),
            "improved": bool(data.get("improved", True)),
            "fixed_old_errors_vi": str(data.get("fixed_old_errors_vi") or "").strip(),
            "remaining_feedback_vi": str(data.get("remaining_feedback_vi") or "").strip(),
            "native_polish": str(data.get("native_polish") or original_native_polish or new_translation).strip(),
            "offline": False,
        }
    except Exception:
        return _offline_evaluate_retranslation(
            source_vi, new_translation, original_translation, original_native_polish
        )
