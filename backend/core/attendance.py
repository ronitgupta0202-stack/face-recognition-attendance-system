"""Attendance calculations and reporting.

Business rules:
* Only ``completed`` lecture sessions count towards attendance percentages.
* Every student on the class roster gets an attendance record when a session
  is created, so an unmarked student is genuinely absent.
* A student is short of attendance when their percentage is below the
  configurable threshold (default 75%).
"""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta

from .db import col, get_threshold, to_jsonable


def today_str() -> str:
    return date.today().isoformat()


def _date_range_match(field: str, date_from: str | None, date_to: str | None) -> dict:
    match: dict = {}
    if date_from or date_to:
        rng = {}
        if date_from:
            rng["$gte"] = date_from
        if date_to:
            rng["$lte"] = date_to
        match[field] = rng
    return match


def session_query(
    class_id=None,
    subject_id=None,
    teacher_id=None,
    date_from: str | None = None,
    date_to: str | None = None,
    status: str | None = "completed",
) -> dict:
    query: dict = {}
    if class_id:
        query["classId"] = class_id
    if subject_id:
        query["subjectId"] = subject_id
    if teacher_id:
        query["teacherId"] = teacher_id
    if status:
        query["status"] = status
    query.update(_date_range_match("date", date_from, date_to))
    return query


def _completed_sessions(db, **kwargs) -> list[dict]:
    return list(
        db.lecture_sessions.find(session_query(**kwargs)).sort(
            [("date", 1), ("startTime", 1)]
        )
    )


def _subject_map(db, subject_ids) -> dict:
    if not subject_ids:
        return {}
    return {
        str(s["_id"]): s
        for s in db.subjects.find({"_id": {"$in": list(subject_ids)}})
    }


def percentage(attended: int, conducted: int) -> float:
    if conducted <= 0:
        return 0.0
    return round((attended / conducted) * 100, 2)


def required_consecutive(attended: int, conducted: int, threshold: float) -> int:
    """Number of consecutive future lectures needed to reach the threshold."""
    t = max(0.0, min(threshold / 100.0, 0.999))
    if conducted <= 0:
        return 0
    if attended / conducted >= t:
        return 0
    needed = (t * conducted - attended) / (1 - t)
    return max(0, math.ceil(needed))


def sessions_until_threshold(attended: int, conducted: int, threshold: float) -> int:
    """Smallest N such that (attended + N) / (conducted + N) >= threshold."""
    return required_consecutive(attended, conducted, threshold)


def _build_summary(attended: int, conducted: int, threshold: float) -> dict:
    pct = percentage(attended, conducted)
    needed = sessions_until_threshold(attended, conducted, threshold)
    return {
        "attended": attended,
        "conducted": conducted,
        "absent": max(0, conducted - attended),
        "percentage": pct,
        "threshold": threshold,
        "isShortage": conducted > 0 and pct < threshold,
        "requiredConsecutive": needed,
        "canRecover": needed == 0 or (attended + needed) / (conducted + needed) >= threshold / 100,
    }


def student_summary(
    db,
    student: dict,
    subject_id=None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> dict:
    threshold = get_threshold(db)
    sessions = _completed_sessions(
        db,
        class_id=student.get("classId"),
        subject_id=subject_id,
        date_from=date_from,
        date_to=date_to,
    )
    session_ids = [s["_id"] for s in sessions]
    present_ids = set()
    if session_ids:
        for record in db.attendance_records.find(
            {
                "studentRecordId": student["_id"],
                "sessionId": {"$in": session_ids},
                "status": "present",
            },
            {"sessionId": 1},
        ):
            present_ids.add(record["sessionId"])

    overall = _build_summary(len(present_ids), len(sessions), threshold)

    by_subject: dict[str, dict] = {}
    subject_ids = {s.get("subjectId") for s in sessions if s.get("subjectId")}
    subjects = _subject_map(db, subject_ids)
    for session in sessions:
        sid = session.get("subjectId")
        if not sid:
            continue
        key = str(sid)
        entry = by_subject.setdefault(
            key,
            {
                "subjectId": key,
                "subjectCode": subjects.get(key, {}).get("code", "-"),
                "subjectName": subjects.get(key, {}).get("name", "Unknown subject"),
                "attended": 0,
                "conducted": 0,
                "percentage": 0.0,
                "isShortage": False,
                "requiredConsecutive": 0,
            },
        )
        entry["conducted"] += 1
        if session["_id"] in present_ids:
            entry["attended"] += 1

    for entry in by_subject.values():
        built = _build_summary(entry["attended"], entry["conducted"], threshold)
        entry.update(
            {
                "percentage": built["percentage"],
                "isShortage": built["isShortage"],
                "requiredConsecutive": built["requiredConsecutive"],
            }
        )

    subject_list = sorted(by_subject.values(), key=lambda x: x["subjectCode"])
    return {
        **overall,
        "studentRecordId": str(student["_id"]),
        "studentId": student.get("studentId"),
        "studentName": student.get("studentName"),
        "classId": str(student.get("classId")) if student.get("classId") else None,
        "subjects": subject_list,
        "shortageSubjects": [s for s in subject_list if s["isShortage"]],
    }


def class_report(
    db,
    class_id,
    subject_id=None,
    date_from: str | None = None,
    date_to: str | None = None,
    include_inactive: bool = False,
) -> dict:
    threshold = get_threshold(db)
    sessions = _completed_sessions(
        db,
        class_id=class_id,
        subject_id=subject_id,
        date_from=date_from,
        date_to=date_to,
    )
    session_ids = [s["_id"] for s in sessions]
    students_query = {"classId": class_id}
    if not include_inactive:
        students_query["status"] = "active"
    students = list(db.students.find(students_query).sort("studentId", 1))
    student_ids = [s["_id"] for s in students]

    present_map: dict = {}
    if session_ids and student_ids:
        for record in db.attendance_records.find(
            {
                "sessionId": {"$in": session_ids},
                "studentRecordId": {"$in": student_ids},
                "status": "present",
            },
            {"studentRecordId": 1},
        ):
            key = record["studentRecordId"]
            present_map[key] = present_map.get(key, 0) + 1

    rows = []
    for student in students:
        summary = _build_summary(
            present_map.get(student["_id"], 0), len(sessions), threshold
        )
        rows.append(
            {
                "studentRecordId": str(student["_id"]),
                "studentId": student.get("studentId"),
                "studentName": student.get("studentName"),
                "email": student.get("email"),
                **summary,
            }
        )

    shortage = [r for r in rows if r["isShortage"]]
    class_doc = db.classes.find_one({"_id": class_id}) or {}
    subject_doc = db.subjects.find_one({"_id": subject_id}) if subject_id else None
    return {
        "classId": str(class_id),
        "className": class_doc.get("name"),
        "classCode": class_doc.get("code"),
        "subject": to_jsonable(subject_doc) if subject_doc else None,
        "threshold": threshold,
        "conducted": len(sessions),
        "studentCount": len(students),
        "shortageCount": len(shortage),
        "averagePercentage": (
            round(sum(r["percentage"] for r in rows) / len(rows), 2) if rows else 0.0
        ),
        "students": rows,
        "shortageStudents": shortage,
        "sessions": [
            {
                "id": str(s["_id"]),
                "date": s.get("date"),
                "startTime": s.get("startTime"),
                "endTime": s.get("endTime"),
                "subjectId": str(s.get("subjectId")) if s.get("subjectId") else None,
                "topic": s.get("topic"),
            }
            for s in sessions
        ],
    }


def session_stats(db, session_id) -> dict:
    total = db.attendance_records.count_documents({"sessionId": session_id})
    present = db.attendance_records.count_documents(
        {"sessionId": session_id, "status": "present"}
    )
    return {
        "totalStudents": total,
        "presentCount": present,
        "absentCount": max(0, total - present),
        "attendancePercentage": percentage(present, total),
    }


def refresh_session_counts(db, session_id) -> dict:
    stats = session_stats(db, session_id)
    db.lecture_sessions.update_one(
        {"_id": session_id},
        {
            "$set": {
                **stats,
                "updatedAt": datetime.now(tz=__import__("datetime").timezone.utc),
            }
        },
    )
    return stats


def global_overview(db) -> dict:
    threshold = get_threshold(db)
    today = today_str()
    week_ago = (date.today() - timedelta(days=6)).isoformat()

    total_students = db.students.count_documents({"status": "active"})
    total_teachers = db.users.count_documents({"role": "teacher", "status": "active"})
    total_classes = db.classes.count_documents({})
    total_subjects = db.subjects.count_documents({})

    today_sessions = list(
        db.lecture_sessions.find({"date": today}).sort("startTime", 1)
    )
    today_session_ids = [s["_id"] for s in today_sessions]
    today_present = 0
    today_total = 0
    if today_session_ids:
        pipeline = [
            {"$match": {"sessionId": {"$in": today_session_ids}}},
            {
                "$group": {
                    "_id": None,
                    "total": {"$sum": 1},
                    "present": {
                        "$sum": {"$cond": [{"$eq": ["$status", "present"]}, 1, 0]}
                    },
                }
            },
        ]
        agg = list(db.attendance_records.aggregate(pipeline))
        if agg:
            today_total = agg[0]["total"]
            today_present = agg[0]["present"]

    trend = []
    for offset in range(6, -1, -1):
        day = (date.today() - timedelta(days=offset)).isoformat()
        ids = [s["_id"] for s in db.lecture_sessions.find({"date": day}, {"_id": 1})]
        if not ids:
            trend.append({"date": day, "percentage": 0, "present": 0, "total": 0})
            continue
        agg = list(
            db.attendance_records.aggregate(
                [
                    {"$match": {"sessionId": {"$in": ids}}},
                    {
                        "$group": {
                            "_id": None,
                            "total": {"$sum": 1},
                            "present": {
                                "$sum": {
                                    "$cond": [{"$eq": ["$status", "present"]}, 1, 0]
                                }
                            },
                        }
                    },
                ]
            )
        )
        present = agg[0]["present"] if agg else 0
        total = agg[0]["total"] if agg else 0
        trend.append(
            {
                "date": day,
                "percentage": percentage(present, total),
                "present": present,
                "total": total,
            }
        )

    recent_sessions = []
    for session in db.lecture_sessions.find({"status": "completed"}).sort(
        [("date", -1), ("startTime", -1)]
    ).limit(5):
        recent_sessions.append(session)

    return {
        "totals": {
            "students": total_students,
            "teachers": total_teachers,
            "classes": total_classes,
            "subjects": total_subjects,
        },
        "today": {
            "date": today,
            "sessions": len(today_sessions),
            "activeSessions": sum(1 for s in today_sessions if s["status"] == "active"),
            "present": today_present,
            "total": today_total,
            "percentage": percentage(today_present, today_total),
        },
        "threshold": threshold,
        "trend": trend,
        "recentSessions": recent_sessions,
        "generatedAt": datetime.utcnow().isoformat(),
    }
