"""Audit trail helper. Audit records are append-only from the API."""
from __future__ import annotations

from .db import col, to_jsonable, utcnow
from .security import client_ip


def record_audit(
    actor: dict | None,
    action: str,
    entity_type: str,
    entity_id=None,
    before: dict | None = None,
    after: dict | None = None,
    reason: str | None = None,
    meta: dict | None = None,
) -> None:
    """Insert an audit log entry.

    ``actor`` may be a user document or None for system actions. Values are
    stripped of secrets and embeddings before being stored.
    """
    def clean(value):
        if not isinstance(value, dict):
            return to_jsonable(value)
        value = dict(value)
        value.pop("passwordHash", None)
        value.pop("embeddings", None)
        value.pop("embedding", None)
        value.pop("_id", None)
        return to_jsonable(value)

    doc = {
        "actorId": actor.get("_id") if actor else None,
        "actorName": (actor.get("name") or actor.get("username")) if actor else "System",
        "actorRole": actor.get("role") if actor else "system",
        "action": action,
        "entityType": entity_type,
        "entityId": str(entity_id) if entity_id is not None else None,
        "before": clean(before) if before else None,
        "after": clean(after) if after else None,
        "reason": reason,
        "meta": to_jsonable(meta) if meta else None,
        "ip": client_ip(),
        "timestamp": utcnow(),
    }
    col("audit_logs").insert_one(doc)
