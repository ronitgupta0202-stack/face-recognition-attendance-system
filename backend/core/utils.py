"""Small request/response helpers used by the route modules."""
from __future__ import annotations

import re
from datetime import date

from flask import request

from .db import sanitize

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")


def json_body() -> dict:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def clean_str(value, max_length: int = 500) -> str:
    if value is None:
        return ""
    return str(value).strip()[:max_length]


def require_fields(data: dict, fields: list[str]) -> str | None:
    missing = [f for f in fields if not str(data.get(f) or "").strip()]
    if missing:
        return f"Missing required field(s): {', '.join(missing)}"
    return None


def valid_email(value: str) -> bool:
    return bool(EMAIL_RE.match(value or ""))


def parse_date(value, label: str = "Date") -> str | None:
    if value in (None, ""):
        return None
    try:
        return date.fromisoformat(str(value).strip()).isoformat()
    except ValueError:
        raise ValueError(f"{label} must be in YYYY-MM-DD format")


def pagination(default_limit: int = 25, max_limit: int = 200):
    try:
        page = max(1, int(request.args.get("page", 1)))
    except (TypeError, ValueError):
        page = 1
    try:
        limit = int(request.args.get("limit", default_limit))
    except (TypeError, ValueError):
        limit = default_limit
    limit = max(1, min(limit, max_limit))
    return page, limit


def doc_out(doc: dict | None) -> dict | None:
    if not doc:
        return None
    data = sanitize(doc)
    if "_id" in data:
        data["id"] = data.pop("_id")
    return data


def docs_out(docs) -> list[dict]:
    return [doc_out(doc) for doc in docs]


def error(message: str, status: int = 400):
    from flask import jsonify

    return jsonify({"success": False, "error": message}), status
