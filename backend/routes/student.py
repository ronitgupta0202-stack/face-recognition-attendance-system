"""Student self-service API."""
from __future__ import annotations

from datetime import date

from flask import Blueprint, jsonify, request

from core.attendance import student_summary
from core.db import col, to_object_id
from core.lookups import enrich_sessions, enrich_subjects, enrich_timetable
from core.security import auth_required, current_user
from core.utils import doc_out, error

bp = Blueprint("student", __name__, url_prefix="/api/student")

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def _student_record(user: dict):
    student = col("students").find_one({"_id": user.get("studentRecordId")})
    return student


def _require_student(user: dict):
    student = _student_record(user)
    if not student:
        return None, error("No student record is linked to this account", 403)
    if student.get("status") != "active":
        return None, error("Your student record is inactive", 403)
    return student, None


def _subject_names(class_id) -> dict:
    return {
        str(s["_id"]): s
        for s in col("subjects").find({"classId": class_id}, {"code": 1, "name": 1})
    }


@bp.get("/dashboard")
@auth_required(["student"])
def dashboard():
    user = current_user()
    student, student_error = _require_student(user)
    if student_error:
        return student_error
    db = col("lecture_sessions").database
    summary = student_summary(db, student)
    today = date.today().isoformat()
    day = date.today().strftime("%A")

    today_classes = enrich_timetable(
        db,
        col("timetable")
        .find({"classId": student["classId"], "day": day})
        .sort("startTime", 1),
    )
    active_sessions = enrich_sessions(
        db,
        col("lecture_sessions")
        .find(
            {
                "classId": student["classId"],
                "date": today,
                "status": {"$in": ["active", "completed"]},
            }
        )
        .sort("startTime", 1),
    )

    session_ids = [
        s["_id"]
        for s in col("lecture_sessions").find(
            {"classId": student["classId"], "status": "completed"},
            {"_id": 1},
        )
    ]
    subjects = _subject_names(student["classId"])
    recent_records = []
    if session_ids:
        for record in (
            col("attendance_records")
            .find(
                {
                    "studentRecordId": student["_id"],
                    "sessionId": {"$in": session_ids},
                }
            )
            .sort([("date", -1), ("startTime", -1)])
            .limit(10)
        ):
            item = doc_out(record)
            subject = subjects.get(str(record.get("subjectId")))
            item["subjectCode"] = subject.get("code") if subject else None
            item["subjectName"] = subject.get("name") if subject else None
            recent_records.append(item)

    class_doc = col("classes").find_one({"_id": student["classId"]}) or {}
    subjects_list = enrich_subjects(
        db, col("subjects").find({"classId": student["classId"]})
    )
    return jsonify(
        {
            "success": True,
            "student": doc_out(student),
            "class": doc_out(class_doc),
            "summary": summary,
            "todayTimetable": today_classes,
            "todaySessions": active_sessions,
            "recentRecords": recent_records,
            "subjects": subjects_list,
            "day": day,
        }
    )


@bp.get("/attendance")
@auth_required(["student"])
def attendance():
    user = current_user()
    student, student_error = _require_student(user)
    if student_error:
        return student_error
    db = col("lecture_sessions").database
    subject_id = to_object_id(request.args.get("subjectId"))
    if subject_id:
        subject = col("subjects").find_one(
            {"_id": subject_id, "classId": student["classId"]}
        )
        if not subject:
            return error("Subject not found in your class", 404)
    summary = student_summary(db, student, subject_id)

    query = {
        "studentRecordId": student["_id"],
        "sessionId": {
            "$in": [
                s["_id"]
                for s in col("lecture_sessions").find(
                    {
                        "classId": student["classId"],
                        "status": "completed",
                        **({"subjectId": subject_id} if subject_id else {}),
                    },
                    {"_id": 1},
                )
            ]
        },
    }
    records = list(
        col("attendance_records")
        .find(query)
        .sort([("date", -1), ("startTime", -1)])
        .limit(500)
    )
    subjects = _subject_names(student["classId"])
    items = []
    for record in records:
        item = doc_out(record)
        subject = subjects.get(str(record.get("subjectId")))
        item["subjectCode"] = subject.get("code") if subject else None
        item["subjectName"] = subject.get("name") if subject else None
        items.append(item)

    return jsonify(
        {
            "success": True,
            "summary": summary,
            "records": items,
            "subjects": enrich_subjects(
                db, col("subjects").find({"classId": student["classId"]})
            ),
        }
    )


@bp.get("/timetable")
@auth_required(["student"])
def timetable():
    user = current_user()
    student, student_error = _require_student(user)
    if student_error:
        return student_error
    db = col("timetable").database
    entries = col("timetable").find({"classId": student["classId"]})
    items = enrich_timetable(db, entries)
    items.sort(
        key=lambda x: (
            DAYS.index(x["day"]) if x.get("day") in DAYS else 99,
            x.get("startTime") or "",
        )
    )
    return jsonify(
        {
            "success": True,
            "items": items,
            "days": DAYS,
            "today": date.today().strftime("%A"),
        }
    )


@bp.get("/profile")
@auth_required(["student"])
def profile():
    user = current_user()
    student, student_error = _require_student(user)
    if student_error:
        return student_error
    class_doc = col("classes").find_one({"_id": student["classId"]})
    return jsonify(
        {
            "success": True,
            "student": doc_out(student),
            "class": doc_out(class_doc),
            "account": {"name": user.get("name"), "email": user.get("email")},
        }
    )
