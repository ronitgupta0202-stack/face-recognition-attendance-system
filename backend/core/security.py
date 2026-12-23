"""Authentication, password hashing and role based access control."""
from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta
from functools import wraps

from flask import current_app, g, jsonify, request
from flask_bcrypt import Bcrypt

from .db import col, sanitize, to_jsonable, utcnow

bcrypt = Bcrypt()

SESSION_TTL_HOURS = int(__import__("os").getenv("SESSION_TTL_HOURS", "12"))


def hash_password(password: str) -> str:
    return bcrypt.generate_password_hash(password).decode("utf-8")


def verify_password(password_hash: str, password: str) -> bool:
    if not password_hash or not password:
        return False
    try:
        return bool(bcrypt.check_password_hash(password_hash, password))
    except Exception:
        return False


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(user: dict) -> str:
    token = secrets.token_urlsafe(48)
    now = utcnow()
    col("auth_sessions").insert_one(
        {
            "tokenHash": _token_hash(token),
            "userId": user["_id"],
            "role": user.get("role"),
            "createdAt": now,
            "expiresAt": now + timedelta(hours=SESSION_TTL_HOURS),
            "lastSeenAt": now,
            "ip": request.remote_addr if request else None,
        }
    )
    return token


def revoke_session(token: str) -> None:
    if token:
        col("auth_sessions").delete_one({"tokenHash": _token_hash(token)})


def revoke_user_sessions(user_id, keep_token: str | None = None) -> None:
    query = {"userId": user_id}
    if keep_token:
        query["tokenHash"] = {"$ne": _token_hash(keep_token)}
    col("auth_sessions").delete_many(query)


def bearer_token() -> str | None:
    header = request.headers.get("Authorization", "")
    if header.lower().startswith("bearer "):
        return header.split(" ", 1)[1].strip()
    return None


def resolve_user():
    token = bearer_token()
    if not token:
        return None
    session = col("auth_sessions").find_one({"tokenHash": _token_hash(token)})
    if not session:
        return None
    if session.get("expiresAt") and session["expiresAt"] < utcnow():
        col("auth_sessions").delete_one({"_id": session["_id"]})
        return None
    user = col("users").find_one({"_id": session["userId"]})
    if not user or user.get("status") != "active":
        return None
    # Keep a lightweight last-seen marker without writing on every request.
    last_seen = session.get("lastSeenAt")
    now = utcnow()
    if not last_seen or (now - last_seen) > timedelta(minutes=5):
        col("auth_sessions").update_one(
            {"_id": session["_id"]}, {"$set": {"lastSeenAt": now}}
        )
    return user


def auth_required(roles: list[str] | tuple[str, ...] | None = None):
    """Protect an endpoint. Optionally restrict to a list of roles."""

    allowed = set(roles) if roles else None

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = resolve_user()
            if not user:
                return (
                    jsonify({"success": False, "error": "Authentication required"}),
                    401,
                )
            if allowed and user.get("role") not in allowed:
                return (
                    jsonify(
                        {
                            "success": False,
                            "error": "You do not have permission to perform this action",
                        }
                    ),
                    403,
                )
            g.current_user = user
            g.current_token = bearer_token()
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def current_user() -> dict:
    user = getattr(g, "current_user", None)
    if not user:
        raise RuntimeError("No authenticated user in request context")
    return user


def public_user(user: dict, include_student: bool = False) -> dict:
    data = {
        "id": str(user["_id"]),
        "name": user.get("name") or user.get("username"),
        "email": user.get("email"),
        "role": user.get("role"),
        "status": user.get("status", "active"),
        "employeeId": user.get("employeeId"),
        "department": user.get("department"),
        "studentRecordId": (
            str(user.get("studentRecordId")) if user.get("studentRecordId") else None
        ),
        "createdAt": to_jsonable(user.get("createdAt")),
        "lastLoginAt": to_jsonable(user.get("lastLoginAt")),
    }
    if include_student and data.get("studentRecordId"):
        student = col("students").find_one({"_id": user["studentRecordId"]})
        if student:
            data["student"] = sanitize(student)
    return data


def password_errors(password: str) -> str | None:
    if not password or len(password) < 8:
        return "Password must be at least 8 characters long"
    if password.lower() == password and password.upper() == password:
        return "Password must contain letters and numbers"
    if not any(ch.isdigit() for ch in password):
        return "Password must contain at least one number"
    if not any(ch.isalpha() for ch in password):
        return "Password must contain at least one letter"
    return None


def client_ip() -> str | None:
    if not request:
        return None
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.remote_addr
