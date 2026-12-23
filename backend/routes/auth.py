"""Authentication endpoints."""
from __future__ import annotations

import threading
import time

from flask import Blueprint, g, jsonify

from core.audit import record_audit
from core.db import col, utcnow
from core.security import (
    auth_required,
    create_session,
    current_user,
    hash_password,
    password_errors,
    public_user,
    revoke_session,
    revoke_user_sessions,
    verify_password,
)
from core.utils import error, json_body, require_fields

bp = Blueprint("auth", __name__, url_prefix="/api/auth")

_attempts: dict[str, list[float]] = {}
_attempts_lock = threading.Lock()
WINDOW_SECONDS = 300
MAX_ATTEMPTS = 8


def _too_many(key: str) -> bool:
    now = time.time()
    with _attempts_lock:
        entries = [t for t in _attempts.get(key, []) if now - t < WINDOW_SECONDS]
        _attempts[key] = entries
        return len(entries) >= MAX_ATTEMPTS


def _record_failure(key: str) -> None:
    with _attempts_lock:
        _attempts.setdefault(key, []).append(time.time())


def _clear(key: str) -> None:
    with _attempts_lock:
        _attempts.pop(key, None)


@bp.post("/login")
def login():
    data = json_body()
    email = str(data.get("email") or data.get("identifier") or "").strip().lower()
    password = str(data.get("password") or "")
    missing = require_fields({"email": email, "password": password}, ["email", "password"])
    if missing:
        return error(missing)

    key = f"{email}"
    if _too_many(key):
        return error("Too many failed attempts. Please try again in a few minutes.", 429)

    user = col("users").find_one({"email": email})
    if not user or not verify_password(user.get("passwordHash", ""), password):
        _record_failure(key)
        record_audit(
            None,
            "auth.login_failed",
            "user",
            user["_id"] if user else None,
            meta={"email": email},
        )
        return error("Invalid email or password", 401)

    if user.get("status") != "active":
        return error("This account has been deactivated. Contact the administrator.", 403)

    if user.get("role") == "student":
        student = col("students").find_one({"_id": user.get("studentRecordId")})
        if not student or student.get("status") != "active":
            return error(
                "Your student record is inactive. Contact the administrator.", 403
            )

    _clear(key)
    token = create_session(user)
    col("users").update_one(
        {"_id": user["_id"]}, {"$set": {"lastLoginAt": utcnow()}}
    )
    record_audit(user, "auth.login", "user", user["_id"])
    user = col("users").find_one({"_id": user["_id"]})
    return jsonify(
        {"success": True, "token": token, "user": public_user(user, include_student=True)}
    )


@bp.get("/me")
@auth_required()
def me():
    user = current_user()
    from core.db import get_threshold

    return jsonify(
        {
            "success": True,
            "user": public_user(user, include_student=True),
            "threshold": get_threshold(),
        }
    )


@bp.post("/logout")
@auth_required()
def logout():
    token = getattr(g, "current_token", None) or ""
    user = current_user()
    revoke_session(token)
    record_audit(user, "auth.logout", "user", user["_id"])
    return jsonify({"success": True})


@bp.post("/change-password")
@auth_required()
def change_password():
    data = json_body()
    current = str(data.get("currentPassword") or "")
    new = str(data.get("newPassword") or "")
    user = current_user()
    if not verify_password(user.get("passwordHash", ""), current):
        return error("Current password is incorrect", 400)
    message = password_errors(new)
    if message:
        return error(message)
    if verify_password(user.get("passwordHash", ""), new):
        return error("New password must be different from the current password")

    col("users").update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "passwordHash": hash_password(new),
                "passwordChangedAt": utcnow(),
                "updatedAt": utcnow(),
            }
        },
    )
    revoke_user_sessions(user["_id"], keep_token=getattr(g, "current_token", None))
    record_audit(user, "auth.change_password", "user", user["_id"])
    return jsonify({"success": True, "message": "Password updated successfully"})
