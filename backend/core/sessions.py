"""Lecture session lifecycle shared by admin and teacher routes."""
from __future__ import annotations

import re
from datetime import date, datetime, timezone

from pymongo.errors import DuplicateKeyError

from .audit import record_audit
from .db import col, to_object_id, utcnow


class SessionError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def validate_time(value: str, label: str) -> str:
    value = (value or "").strip()
    if not TIME_RE.match(value):
        raise SessionError(f"{label} must be in HH:MM (24 hour) format")
    return value


def create_lecture_session(
    db,
    actor: dict,
    class_id,
    subject_id,
    date_str: str,
    start_time: str,
    end_time: str,
    topic: str | None = None,
    room: str | None = None,
    teacher_id=None,
) -> dict:
    class_oid = to_object_id(class_id)
    subject_oid = to_object_id(subject_id)
    if not class_oid or not subject_oid:
        raise SessionError("Class and subject are required")

    klass = db.classes.find_one({"_id": class_oid})
    if not klass:
        raise SessionError("Class not found", 404)
    subject = db.subjects.find_one({"_id": subject_oid})
    if not subject:
        raise SessionError("Subject not found", 404)
    if subject.get("classId") != class_oid:
        raise SessionError("The selected subject is not taught in this class")
    if subject.get("status", "active") != "active":
        raise SessionError("The selected subject is inactive")

    resolved_teacher = subject.get("teacherId")
    requested_teacher = to_object_id(teacher_id)
    if actor.get("role") == "teacher":
        if resolved_teacher != actor["_id"]:
            raise SessionError(
                "You can only start sessions for subjects assigned to you", 403
            )
    elif requested_teacher:
        resolved_teacher = requested_teacher
    if not resolved_teacher:
        raise SessionError("This subject has no assigned teacher")

    teacher = db.users.find_one(
        {"_id": resolved_teacher, "role": "teacher", "status": "active"}
    )
    if not teacher:
        raise SessionError("The assigned teacher account is not active")

    try:
        session_date = date.fromisoformat((date_str or "").strip())
    except ValueError as exc:
        raise SessionError("Date must be in YYYY-MM-DD format") from exc
    if session_date > date.today():
        raise SessionError("A lecture session cannot be created for a future date")
    date_value = session_date.isoformat()

    start_time = validate_time(start_time, "Start time")
    end_time = validate_time(end_time, "End time")
    if end_time <= start_time:
        raise SessionError("End time must be after start time")

    roster = list(
        db.students.find(
            {"classId": class_oid, "status": "active"}, {"_id": 1, "studentId": 1, "studentName": 1}
        )
    )
    if not roster:
        raise SessionError("This class has no active students yet")

    duplicate = db.lecture_sessions.find_one(
        {
            "classId": class_oid,
            "subjectId": subject_oid,
            "date": date_value,
            "startTime": start_time,
            "status": {"$in": ["active", "completed"]},
        }
    )
    if duplicate:
        raise SessionError(
            "A lecture for this class, subject and time already exists", 409
        )

    now = utcnow()
    session_doc = {
        "classId": class_oid,
        "subjectId": subject_oid,
        "teacherId": resolved_teacher,
        "date": date_value,
        "startTime": start_time,
        "endTime": end_time,
        "topic": (topic or "").strip() or None,
        "room": (room or subject.get("room") or "").strip() or None,
        "status": "active",
        "totalStudents": len(roster),
        "presentCount": 0,
        "absentCount": len(roster),
        "attendancePercentage": 0.0,
        "createdBy": actor["_id"],
        "createdAt": now,
        "updatedAt": now,
        "completedAt": None,
    }
    try:
        result = db.lecture_sessions.insert_one(session_doc)
    except DuplicateKeyError as exc:
        raise SessionError(
            "A lecture for this class, subject and time already exists", 409
        ) from exc
    session_doc["_id"] = result.inserted_id

    records = [
        {
            "sessionId": result.inserted_id,
            "studentRecordId": student["_id"],
            "rollNo": student.get("studentId"),
            "studentName": student.get("studentName"),
            "classId": class_oid,
            "subjectId": subject_oid,
            "teacherId": resolved_teacher,
            "date": date_value,
            "startTime": start_time,
            "status": "absent",
            "method": None,
            "faceDistance": None,
            "markedAt": None,
            "markedBy": None,
            "note": None,
            "createdAt": now,
            "updatedAt": now,
        }
        for student in roster
    ]
    if records:
        db.attendance_records.insert_many(records, ordered=False)

    record_audit(
        actor,
        "session.create",
        "lecture_session",
        result.inserted_id,
        after=session_doc,
        meta={"students": len(roster)},
    )
    return session_doc


def complete_session(db, actor: dict, session_id, reason: str | None = None) -> dict:
    session = db.lecture_sessions.find_one({"_id": session_id})
    if not session:
        raise SessionError("Session not found", 404)
    if actor.get("role") == "teacher" and session["teacherId"] != actor["_id"]:
        raise SessionError("You can only close your own sessions", 403)
    if session["status"] == "completed":
        raise SessionError("This session is already completed")
    if session["status"] == "cancelled":
        raise SessionError("A cancelled session cannot be completed")

    present = db.attendance_records.count_documents(
        {"sessionId": session_id, "status": "present"}
    )
    total = db.attendance_records.count_documents({"sessionId": session_id})
    now = utcnow()
    update = {
        "status": "completed",
        "presentCount": present,
        "absentCount": max(0, total - present),
        "totalStudents": total,
        "attendancePercentage": round((present / total) * 100, 2) if total else 0.0,
        "completedAt": now,
        "completedBy": actor["_id"],
        "updatedAt": now,
    }
    if reason:
        update["closingNote"] = reason
    db.lecture_sessions.update_one({"_id": session_id}, {"$set": update})
    record_audit(
        actor,
        "session.complete",
        "lecture_session",
        session_id,
        before=session,
        after={**session, **update},
        reason=reason,
    )
    return db.lecture_sessions.find_one({"_id": session_id})


def cancel_session(db, actor: dict, session_id, reason: str) -> dict:
    session = db.lecture_sessions.find_one({"_id": session_id})
    if not session:
        raise SessionError("Session not found", 404)
    if actor.get("role") == "teacher" and session["teacherId"] != actor["_id"]:
        raise SessionError("You can only cancel your own sessions", 403)
    if session["status"] == "completed":
        raise SessionError("Completed sessions cannot be cancelled")
    if session["status"] == "cancelled":
        raise SessionError("This session is already cancelled")
    if not (reason or "").strip():
        raise SessionError("A cancellation reason is required")

    now = utcnow()
    update = {
        "status": "cancelled",
        "cancelReason": reason.strip(),
        "cancelledAt": now,
        "cancelledBy": actor["_id"],
        "updatedAt": now,
    }
    db.lecture_sessions.update_one({"_id": session_id}, {"$set": update})
    record_audit(
        actor,
        "session.cancel",
        "lecture_session",
        session_id,
        before=session,
        after={**session, **update},
        reason=reason.strip(),
    )
    return db.lecture_sessions.find_one({"_id": session_id})


def delete_session(db, actor: dict, session_id) -> None:
    session = db.lecture_sessions.find_one({"_id": session_id})
    if not session:
        raise SessionError("Session not found", 404)
    if session["status"] == "completed":
        raise SessionError("Completed sessions are part of attendance history and cannot be deleted")
    db.lecture_sessions.delete_one({"_id": session_id})
    db.attendance_records.delete_many({"sessionId": session_id})
    record_audit(
        actor,
        "session.delete",
        "lecture_session",
        session_id,
        before=session,
    )


def update_attendance_record(
    db,
    actor: dict,
    record_id,
    status: str,
    reason: str,
    note: str | None = None,
) -> dict:
    if status not in {"present", "absent"}:
        raise SessionError("Status must be present or absent")
    if not (reason or "").strip():
        raise SessionError("A reason is required for manual attendance changes")

    record = db.attendance_records.find_one({"_id": record_id})
    if not record:
        raise SessionError("Attendance record not found", 404)
    session = db.lecture_sessions.find_one({"_id": record["sessionId"]})
    if not session:
        raise SessionError("Associated session not found", 404)
    if session["status"] != "completed":
        raise SessionError(
            "Manual corrections are only allowed for completed sessions. "
            "Use the live session screen to mark attendance."
        )
    if actor.get("role") == "teacher" and session["teacherId"] != actor["_id"]:
        raise SessionError("You can only correct attendance in your own sessions", 403)

    now = datetime.now(timezone.utc)
    update = {
        "status": status,
        "method": "manual",
        "markedAt": now,
        "markedBy": actor["_id"],
        "note": note,
        "correction": {
            "reason": reason.strip(),
            "previousStatus": record.get("status"),
            "correctedBy": actor["_id"],
            "correctedAt": now,
        },
        "updatedAt": now,
    }
    db.attendance_records.update_one({"_id": record_id}, {"$set": update})
    present = db.attendance_records.count_documents(
        {"sessionId": session["_id"], "status": "present"}
    )
    total = db.attendance_records.count_documents({"sessionId": session["_id"]})
    db.lecture_sessions.update_one(
        {"_id": session["_id"]},
        {
            "$set": {
                "presentCount": present,
                "absentCount": max(0, total - present),
                "totalStudents": total,
                "attendancePercentage": round((present / total) * 100, 2) if total else 0,
                "updatedAt": now,
            }
        },
    )
    updated = db.attendance_records.find_one({"_id": record_id})
    record_audit(
        actor,
        "attendance.correct",
        "attendance_record",
        record_id,
        before=record,
        after=updated,
        reason=reason.strip(),
        meta={"studentName": record.get("studentName"), "rollNo": record.get("rollNo")},
    )
    return updated
