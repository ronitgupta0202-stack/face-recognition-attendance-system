"""Database helpers, serialization and index management."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo import ASCENDING, DESCENDING, MongoClient

_client: MongoClient | None = None
_db = None

DEFAULT_THRESHOLD = 75.0


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def init_db(app) -> Any:
    """Initialise the Mongo client for the Flask app and ensure indexes."""
    global _client, _db
    uri = os.getenv("MONGODB_URI", "mongodb://localhost:27017/")
    db_name = os.getenv("DATABASE_NAME", "facerecognition")
    _client = MongoClient(
        uri,
        serverSelectionTimeoutMS=5000,
        uuidRepresentation="standard",
        tz_aware=True,
    )
    _db = _client[db_name]
    app.config["DB"] = _db
    ensure_indexes(_db)
    ensure_defaults(_db)
    return _db


def get_db():
    if _db is None:
        raise RuntimeError("Database has not been initialised")
    return _db


def col(name: str):
    return get_db()[name]


def ensure_indexes(db) -> None:
    db.users.create_index("email", unique=True)
    db.users.create_index([("role", ASCENDING), ("status", ASCENDING)])

    db.students.create_index("studentId", unique=True)
    db.students.create_index("email", unique=True)
    db.students.create_index([("classId", ASCENDING), ("status", ASCENDING)])

    db.classes.create_index("code", unique=True)
    db.subjects.create_index("code", unique=True)
    db.subjects.create_index([("classId", ASCENDING), ("teacherId", ASCENDING)])

    db.timetable.create_index([("classId", ASCENDING), ("day", ASCENDING)])
    db.timetable.create_index([("teacherId", ASCENDING), ("day", ASCENDING)])

    db.lecture_sessions.create_index(
        [("classId", ASCENDING), ("subjectId", ASCENDING), ("date", ASCENDING), ("startTime", ASCENDING)],
        unique=True,
        name="uniq_active_slot",
        partialFilterExpression={"status": {"$in": ["active", "completed"]}},
    )
    db.lecture_sessions.create_index([("teacherId", ASCENDING), ("date", DESCENDING)])
    db.lecture_sessions.create_index([("date", DESCENDING), ("status", ASCENDING)])

    db.attendance_records.create_index(
        [("sessionId", ASCENDING), ("studentRecordId", ASCENDING)],
        unique=True,
        name="uniq_session_student",
    )
    db.attendance_records.create_index([("studentRecordId", ASCENDING), ("date", DESCENDING)])
    db.attendance_records.create_index([("subjectId", ASCENDING), ("date", DESCENDING)])
    db.attendance_records.create_index([("classId", ASCENDING), ("date", DESCENDING)])
    db.attendance_records.create_index([("teacherId", ASCENDING), ("date", DESCENDING)])

    db.audit_logs.create_index([("timestamp", DESCENDING)])
    db.audit_logs.create_index([("action", ASCENDING), ("timestamp", DESCENDING)])

    db.auth_sessions.create_index("tokenHash", unique=True)
    db.auth_sessions.create_index("expiresAt", expireAfterSeconds=0)
    db.auth_sessions.create_index([("userId", ASCENDING)])

    db.settings.create_index("key", unique=True)


def ensure_defaults(db) -> None:
    if not db.settings.find_one({"key": "attendance_threshold"}):
        db.settings.insert_one(
            {
                "key": "attendance_threshold",
                "value": DEFAULT_THRESHOLD,
                "updatedAt": utcnow(),
                "updatedBy": "system",
            }
        )


def get_threshold(db=None) -> float:
    if db is None:
        db = get_db()
    try:
        doc = db.settings.find_one({"key": "attendance_threshold"})
        if doc and doc.get("value") is not None:
            return float(doc["value"])
    except Exception:
        pass
    return DEFAULT_THRESHOLD


def to_object_id(value: Any) -> ObjectId | None:
    if isinstance(value, ObjectId):
        return value
    if not value:
        return None
    try:
        return ObjectId(str(value))
    except Exception:
        return None


def to_jsonable(value: Any) -> Any:
    """Recursively convert Mongo/BSON values into JSON-safe values."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    if isinstance(value, dict):
        return {k: to_jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [to_jsonable(v) for v in value]
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return value


def sanitize(doc: dict, remove_embeddings: bool = True) -> dict:
    """Return a JSON-safe copy of a document without secrets/embeddings."""
    if not doc:
        return {}
    out = dict(doc)
    out.pop("passwordHash", None)
    if remove_embeddings:
        out.pop("embeddings", None)
    out.pop("embedding", None)
    return to_jsonable(out)


def ok(payload: dict | None = None, **kwargs):
    data = {"success": True}
    if payload:
        data.update(payload)
    data.update(kwargs)
    return data
