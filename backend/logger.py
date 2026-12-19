"""Structured observability logger for AuditTrace AI.

Provides INFO-level telemetry for every backend function call (with sanitized
parameters and execution latency) and every Google GenAI Interactions API call
(model, configuration, prompt metadata, outputs, token usage, and step types),
while automatically stripping raw base64/binary payloads and redacting secrets.
"""

from __future__ import annotations

import functools
import inspect
import json
import logging
import re
import time
from typing import Any, Callable, Dict, List, Optional, TypeVar

from backend import config

F = TypeVar("F", bound=Callable[..., Any])

# Heuristic patterns for base64/binary blobs and sensitive secret keys
_BASE64_BLOB_RE = re.compile(r"^[A-Za-z0-9+/=\r\n]{160,}$")
_SECRET_KEY_SUBSTRINGS = (
    "api_key",
    "apikey",
    "authorization",
    "secret",
    "password",
    "access_token",
    "auth_token",
    "refresh_token",
    "id_token",
    "api_token",
    "bearer",
)
_MAX_STRING_LOG_LEN = 320
_MAX_COLLECTION_ITEMS = 12


def _setup_logger() -> logging.Logger:
    """Configure and return the shared AuditTrace AI application logger."""
    logger = logging.getLogger("audittrace")
    level = getattr(logging, config.LOG_LEVEL, logging.INFO)
    logger.setLevel(level)

    if not logger.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            fmt="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
        logger.propagate = False

    return logger


logger: logging.Logger = _setup_logger()


def sanitize_for_logging(value: Any, key_name: str = "", depth: int = 0) -> Any:
    """Recursively sanitize values for safe, concise structured logging.

    Redacts secrets (API keys, tokens, auth headers), replaces raw binary bytes
    or long base64 strings with compact length summaries, and truncates overly
    verbose text/collections.
    """
    if depth > 5:
        return "<max-depth>"

    lowered_key = key_name.lower()
    if any(token in lowered_key for token in _SECRET_KEY_SUBSTRINGS):
        if isinstance(value, str) and value:
            return f"<redacted len={len(value)}>"
        return "<redacted>" if value else value

    if isinstance(value, (bytes, bytearray, memoryview)):
        return f"<binary bytes={len(value)}>"

    if isinstance(value, str):
        if value.startswith("data:") and ";base64," in value[:80]:
            return f"<data-uri-base64 chars={len(value)}>"
        if _BASE64_BLOB_RE.match(value.strip()):
            return f"<base64-inline chars={len(value)}>"
        if len(value) > _MAX_STRING_LOG_LEN:
            return f"{value[:_MAX_STRING_LOG_LEN]}...<truncated total_chars={len(value)}>"
        return value

    if isinstance(value, (int, float, bool)) or value is None:
        return value

    if isinstance(value, dict):
        sanitized: Dict[str, Any] = {}
        items = list(value.items())
        for k, v in items[:_MAX_COLLECTION_ITEMS]:
            str_k = str(k)
            if str_k.lower() in ("data", "inline_data", "blob") and isinstance(v, (str, bytes)):
                sanitized[str_k] = f"<inline-data-stripped len={len(v)}>"
            else:
                sanitized[str_k] = sanitize_for_logging(v, key_name=str_k, depth=depth + 1)
        if len(items) > _MAX_COLLECTION_ITEMS:
            sanitized["__omitted_keys__"] = len(items) - _MAX_COLLECTION_ITEMS
        return sanitized

    if isinstance(value, (list, tuple, set)):
        seq = list(value)
        sanitized_list = [
            sanitize_for_logging(item, key_name=key_name, depth=depth + 1)
            for item in seq[:_MAX_COLLECTION_ITEMS]
        ]
        if len(seq) > _MAX_COLLECTION_ITEMS:
            sanitized_list.append(f"<+{len(seq) - _MAX_COLLECTION_ITEMS} more items>")
        return sanitized_list

    return f"<{type(value).__name__}: {str(value)[:120]}>"


def _format_json(payload: Dict[str, Any]) -> str:
    """Serialize a structured log payload to compact JSON safely."""
    try:
        return json.dumps(payload, ensure_ascii=False, default=str)
    except Exception:
        return str(payload)


def log_function_call(func: F) -> F:
    """Decorator that logs function invocations, sanitized parameters, and duration at INFO level."""
    sig = inspect.signature(func)
    is_async = inspect.iscoroutinefunction(func)

    def _build_params(args: tuple[Any, ...], kwargs: Dict[str, Any]) -> Dict[str, Any]:
        bound = sig.bind_partial(*args, **kwargs)
        bound.apply_defaults()
        return {
            name: sanitize_for_logging(val, key_name=name)
            for name, val in bound.arguments.items()
            if name != "self"
        }

    if is_async:

        @functools.wraps(func)
        async def async_wrapper(*args: Any, **kwargs: Any) -> Any:
            start = time.perf_counter()
            params = _build_params(args, kwargs)
            logger.info(
                "FUNC_CALL %s",
                _format_json({"fn": func.__qualname__, "params": params}),
            )
            try:
                result = await func(*args, **kwargs)
                elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
                logger.info(
                    "FUNC_OK %s",
                    _format_json({"fn": func.__qualname__, "duration_ms": elapsed_ms}),
                )
                return result
            except Exception as exc:
                elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
                logger.error(
                    "FUNC_ERR %s",
                    _format_json(
                        {
                            "fn": func.__qualname__,
                            "duration_ms": elapsed_ms,
                            "error": f"{type(exc).__name__}: {exc}",
                        }
                    ),
                )
                raise

        return async_wrapper  # type: ignore[return-value]

    @functools.wraps(func)
    def sync_wrapper(*args: Any, **kwargs: Any) -> Any:
        start = time.perf_counter()
        params = _build_params(args, kwargs)
        logger.info(
            "FUNC_CALL %s",
            _format_json({"fn": func.__qualname__, "params": params}),
        )
        try:
            result = func(*args, **kwargs)
            elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
            logger.info(
                "FUNC_OK %s",
                _format_json({"fn": func.__qualname__, "duration_ms": elapsed_ms}),
            )
            return result
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
            logger.error(
                "FUNC_ERR %s",
                _format_json(
                    {
                        "fn": func.__qualname__,
                        "duration_ms": elapsed_ms,
                        "error": f"{type(exc).__name__}: {exc}",
                    }
                ),
            )
            raise

    return sync_wrapper  # type: ignore[return-value]


def log_genai_interaction(
    *,
    stage: str,
    model: str,
    attempt: int,
    request_config: Dict[str, Any],
    prompt_chars: int,
    previous_interaction_id: Optional[str] = None,
    interaction_id: Optional[str] = None,
    duration_ms: Optional[float] = None,
    step_types: Optional[List[str]] = None,
    usage: Optional[Dict[str, Any]] = None,
    output_preview: Optional[str] = None,
    error: Optional[str] = None,
) -> None:
    """Emit structured INFO/ERROR telemetry for a Google GenAI Interactions API call."""
    payload: Dict[str, Any] = {
        "stage": stage,
        "model": model,
        "attempt": attempt,
        "config": sanitize_for_logging(request_config),
        "prompt_chars": prompt_chars,
        "previous_interaction_id": previous_interaction_id,
        "interaction_id": interaction_id,
        "duration_ms": round(duration_ms, 1) if duration_ms is not None else None,
        "step_types": step_types or [],
        "usage": sanitize_for_logging(usage) if usage else None,
        "output_preview": sanitize_for_logging(output_preview) if output_preview else None,
    }
    if error:
        payload["error"] = error
        logger.warning("GENAI_INTERACTION_ERR %s", _format_json(payload))
    else:
        logger.info("GENAI_INTERACTION %s", _format_json(payload))
