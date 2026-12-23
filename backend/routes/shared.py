"""Shared, role-aware endpoints."""
from __future__ import annotations

import re
from datetime import date

from flask import Blueprint, jsonify, request

from core.attendance import student_summary
from core.db import col, get_threshold, to_object_id
from core.face import model_manager
from core.lookups import enrich_subjects
from core.security import auth_required, current_user
from core.sessions import SessionError, update_attendance_record
from core.utils import (
    clean_str,
    doc_out,
    docs_out,
    error,
    json_body,
    pagination,
    parse_date,
)

bp = Blueprint("shared", __name__, url_prefix="/api")

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


@bp.get("/health")
def health():
    db_ok = True
    db_error = None
    try:
        col("settings").database.command("ping")
    except Exception as exc:  # pragma: no cover - depends on environment
        db_ok = False
        db_error = str(exc)
    return (
        jsonify(
            {
                "success": db_ok,
                "database": {"ok": db_ok, "error": db_error},
                "faceService": model_manager.status(),
                "time": __import__("datetime").datetime.utcnow().isoformat(),
            }
        ),
        200 if db_ok else 503,
    )


@bp.get("/meta")
@auth_required()
def meta():
    user = current_user()
    role = user.get("role")
    class_ids = []
    subject_query: dict = {}

    if role == "admin":
        classes = list(col("classes").find().sort("name", 1))
        subjects = list(col("subjects").find().sort("code", 1))
        teachers = list(
            col("users")
            .find({"role": "teacher", "status": "active"})
            .sort("name", 1)
        )
    elif role == "teacher":
        subject_query = {"teacherId": user["_id"]}
        subjects = list(col("subjects").find(subject_query).sort("code", 1))
        class_ids = [s["classId"] for s in subjects]
        classes = list(col("classes").find({"_id": {"$in": class_ids}}).sort("name", 1))
        teachers = []
    else:
        student = col("students").find_one({"_id": user.get("studentRecordId")})
        class_ids = [student["classId"]] if student else []
        classes = list(col("classes").find({"_id": {"$in": class_ids}}))
        subjects = list(
            col("subjects").find({"classId": {"$in": class_ids}}).sort("code", 1)
        )
        teachers = []

    settings = {
        s["key"]: s.get("value") for s in col("settings").find()
    }
    institution = settings.get("institution_name") or "Academic Attendance Portal"

    return jsonify(
        {
            "success": True,
            "role": role,
            "user": {
                "id": str(user["_id"]),
                "name": user.get("name"),
                "email": user.get("email"),
            },
            "classes": docs_out(classes),
            "subjects": enrich_subjects(col("subjects").database, subjects),
            "teachers": docs_out(teachers),
            "days": DAYS,
            "threshold": get_threshold(),
            "institutionName": institution,
            "today": date.today().isoformat(),
            "todayName": date.today().strftime("%A"),
        }
    )


def _enrich_records(records) -> list[dict]:
    records = list(records)
    db = col("attendance_records").database
    class_ids = [r.get("classId") for r in records]
    subject_ids = [r.get("subjectId") for r in records]
    teacher_ids = [r.get("teacherId") for r in records]
    session_ids = [r.get("sessionId") for r in records]
    classes = {
        c["_id"]: c for c in db.classes.find({"_id": {"$in": list(set(class_ids))}})
    }
    subjects = {
        s["_id"]: s
        for s in db.subjects.find({"_id": {"$in": list(set(subject_ids))}})
    }
    teachers = {
        u["_id"]: u
        for u in db.users.find(
            {"_id": {"$in": list(set(teacher_ids))}}, {"name": 1}
        )
    }
    sessions = {
        s["_id"]: s
        for s in db.lecture_sessions.find(
            {"_id": {"$in": list(set(session_ids))}}, {"status": 1, "topic": 1}
        )
    }
    out = []
    for record in records:
        item = doc_out(record)
        klass = classes.get(record.get("classId"))
        subject = subjects.get(record.get("subjectId"))
        teacher = teachers.get(record.get("teacherId"))
        session = sessions.get(record.get("sessionId"))
        item["className"] = klass.get("name") if klass else None
        item["classCode"] = klass.get("code") if klass else None
        item["subjectName"] = subject.get("name") if subject else None
        item["subjectCode"] = subject.get("code") if subject else None
        item["teacherName"] = teacher.get("name") if teacher else None
        item["sessionStatus"] = session.get("status") if session else None
        item["topic"] = session.get("topic") if session else None
        out.append(item)
    return out


@bp.get("/attendance/records")
@auth_required()
def attendance_records():
    user = current_user()
    page, limit = pagination(50)
    query: dict = {}

    if user.get("role") == "teacher":
        query["teacherId"] = user["_id"]
    elif user.get("role") == "student":
        query["studentRecordId"] = user.get("studentRecordId")

    session_id = to_object_id(request.args.get("sessionId"))
    if session_id:
        query["sessionId"] = session_id
    class_id = to_object_id(request.args.get("classId"))
    if class_id:
        query["classId"] = class_id
    subject_id = to_object_id(request.args.get("subjectId"))
    if subject_id:
        query["subjectId"] = subject_id
    student_record_id = to_object_id(request.args.get("studentRecordId"))
    if student_record_id:
        if user.get("role") == "student":
            return error("You can only view your own attendance", 403)
        query["studentRecordId"] = student_record_id
    status = request.args.get("status")
    if status in ("present", "absent"):
        query["status"] = status
    try:
        date_from = parse_date(request.args.get("dateFrom"), "From date")
        date_to = parse_date(request.args.get("dateTo"), "To date")
    except ValueError as exc:
        return error(str(exc))
    if request.args.get("date"):
        query["date"] = request.args["date"]
    elif date_from or date_to:
        match = {}
        if date_from:
            match["$gte"] = date_from
        if date_to:
            match["$lte"] = date_to
        query["date"] = match
    q = clean_str(request.args.get("q"), 100)
    if q:
        regex = re.compile(re.escape(q), re.IGNORECASE)
        query["$or"] = [{"studentName": regex}, {"rollNo": regex}]

    total = col("attendance_records").count_documents(query)
    records = list(
        col("attendance_records")
        .find(query)
        .sort([("date", -1), ("startTime", -1), ("rollNo", 1)])
        .skip((page - 1) * limit)
        .limit(limit)
    )
    return jsonify(
        {
            "success": True,
            "items": _enrich_records(records),
            "total": total,
            "page": page,
            "limit": limit,
            "pages": max(1, (total + limit - 1) // limit),
        }
    )


@bp.get("/attendance/records/<record_id>")
@auth_required()
def get_record(record_id):
    oid = to_object_id(record_id)
    record = col("attendance_records").find_one({"_id": oid}) if oid else None
    if not record:
        return error("Attendance record not found", 404)
    user = current_user()
    if user.get("role") == "teacher" and record.get("teacherId") != user["_id"]:
        return error("You can only view records from your own sessions", 403)
    if user.get("role") == "student" and record.get("studentRecordId") != user.get("studentRecordId"):
        return error("You can only view your own attendance", 403)
    return jsonify({"success": True, "record": _enrich_records([record])[0]})


@bp.patch("/attendance/records/<record_id>")
@auth_required(["admin", "teacher"])
def correct_record(record_id):
    user = current_user()
    oid = to_object_id(record_id)
    record = col("attendance_records").find_one({"_id": oid}) if oid else None
    if not record:
        return error("Attendance record not found", 404)
    data = json_body()
    reason = clean_str(data.get("reason"), 300)
    try:
        updated = update_attendance_record(
            col("attendance_records").database,
            user,
            oid,
            clean_str(data.get("status"), 20),
            reason,
            clean_str(data.get("note"), 300) or None,
        )
    except SessionError as exc:
        return error(str(exc), exc.status)
    return jsonify(
        {
            "success": True,
            "record": _enrich_records([updated])[0],
            "message": "Attendance corrected",
        }
    )


@bp.get("/students/<student_id>/attendance")
@auth_required(["admin"])
def student_attendance(student_id):
    oid = to_object_id(student_id)
    student = col("students").find_one({"_id": oid}) if oid else None
    if not student:
        return error("Student not found", 404)
    subject_id = to_object_id(request.args.get("subjectId"))
    summary = student_summary(
        col("students").database,
        student,
        subject_id,
    )
    return jsonify({"success": True, "attendance": summary})
