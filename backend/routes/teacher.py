"""Teacher API: schedule, live sessions and face-recognition attendance."""
from __future__ import annotations

import csv
import io
import re
from datetime import date, timedelta

from flask import Blueprint, Response, jsonify, request

from core.attendance import class_report, percentage
from core.audit import record_audit
from core.db import col, to_object_id, utcnow
from core.face import FaceServiceError, recognize_students
from core.lookups import (
    enrich_sessions,
    enrich_students,
    enrich_subjects,
    enrich_timetable,
)
from core.security import auth_required, current_user
from core.sessions import (
    SessionError,
    cancel_session,
    complete_session,
    create_lecture_session,
    update_attendance_record,
)
from core.utils import (
    clean_str,
    doc_out,
    error,
    json_body,
    pagination,
    parse_date,
)

bp = Blueprint("teacher", __name__, url_prefix="/api/teacher")

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def _assigned_subjects(teacher_id):
    return list(col("subjects").find({"teacherId": teacher_id}).sort("code", 1))


def _assigned_class_ids(teacher_id) -> list:
    return col("subjects").distinct("classId", {"teacherId": teacher_id})


def _teacher_session(session_id, teacher: dict):
    oid = to_object_id(session_id)
    session = col("lecture_sessions").find_one({"_id": oid}) if oid else None
    if not session:
        return None, error("Session not found", 404)
    if session.get("teacherId") != teacher["_id"]:
        return None, error("You can only access your own sessions", 403)
    return session, None


def _detail(session: dict) -> dict:
    records = list(
        col("attendance_records")
        .find({"sessionId": session["_id"]})
        .sort("rollNo", 1)
    )
    students = {
        s["_id"]: s
        for s in col("students").find(
            {"_id": {"$in": [r["studentRecordId"] for r in records]}},
            {"email": 1, "phone": 1, "className": 1},
        )
    }
    items = []
    for record in records:
        item = doc_out(record)
        student = students.get(record["studentRecordId"], {})
        item["email"] = student.get("email")
        item["phone"] = student.get("phone")
        items.append(item)
    present = sum(1 for r in records if r.get("status") == "present")
    return {
        "session": enrich_sessions(col("lecture_sessions").database, [session])[0],
        "records": items,
        "stats": {
            "total": len(records),
            "present": present,
            "absent": len(records) - present,
            "percentage": round((present / len(records)) * 100, 2) if records else 0,
        },
    }


@bp.get("/dashboard")
@auth_required(["teacher"])
def dashboard():
    db = col("lecture_sessions").database
    teacher = current_user()
    today = date.today().isoformat()
    day_name = date.today().strftime("%A")
    class_ids = _assigned_class_ids(teacher["_id"])
    subjects = _assigned_subjects(teacher["_id"])

    today_sessions = enrich_sessions(
        db,
        col("lecture_sessions")
        .find({"teacherId": teacher["_id"], "date": today})
        .sort("startTime", 1),
    )
    active = col("lecture_sessions").find_one(
        {"teacherId": teacher["_id"], "status": "active"}
    )
    today_timetable = enrich_timetable(
        db,
        col("timetable")
        .find({"teacherId": teacher["_id"], "day": day_name})
        .sort("startTime", 1),
    )
    recent = enrich_sessions(
        db,
        col("lecture_sessions")
        .find({"teacherId": teacher["_id"], "status": "completed"})
        .sort([("date", -1), ("startTime", -1)])
        .limit(6),
    )
    student_count = (
        col("students").count_documents(
            {"classId": {"$in": class_ids}, "status": "active"}
        )
        if class_ids
        else 0
    )

    overall = list(
        col("attendance_records").aggregate(
            [
                {
                    "$match": {
                        "teacherId": teacher["_id"],
                        "sessionId": {
                            "$in": [
                                s["_id"]
                                for s in col("lecture_sessions").find(
                                    {
                                        "teacherId": teacher["_id"],
                                        "status": "completed",
                                    },
                                    {"_id": 1},
                                )
                            ]
                        },
                    }
                },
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
        )
    )
    overall_present = overall[0]["present"] if overall else 0
    overall_total = overall[0]["total"] if overall else 0

    trend = []
    for offset in range(6, -1, -1):
        day = (date.today() - timedelta(days=offset)).isoformat()
        ids = [
            s["_id"]
            for s in col("lecture_sessions").find(
                {"teacherId": teacher["_id"], "date": day}, {"_id": 1}
            )
        ]
        present = 0
        total = 0
        if ids:
            agg = list(
                col("attendance_records").aggregate(
                    [
                        {"$match": {"sessionId": {"$in": ids}}},
                        {
                            "$group": {
                                "_id": None,
                                "total": {"$sum": 1},
                                "present": {
                                    "$sum": {
                                        "$cond": [
                                            {"$eq": ["$status", "present"]},
                                            1,
                                            0,
                                        ]
                                    }
                                },
                            }
                        },
                    ]
                )
            )
            if agg:
                present = agg[0]["present"]
                total = agg[0]["total"]
        trend.append(
            {
                "date": day,
                "percentage": percentage(present, total),
                "present": present,
                "total": total,
            }
        )

    return jsonify(
        {
            "success": True,
            "stats": {
                "students": student_count,
                "classes": len(class_ids),
                "subjects": len(subjects),
                "todaySessions": len(today_sessions),
                "completedSessions": col("lecture_sessions").count_documents(
                    {"teacherId": teacher["_id"], "status": "completed"}
                ),
                "overallPercentage": percentage(overall_present, overall_total),
                "attended": overall_present,
                "conducted": overall_total,
            },
            "todaySessions": today_sessions,
            "todayTimetable": today_timetable,
            "recentSessions": recent,
            "assignedSubjects": enrich_subjects(db, subjects),
            "activeSession": enrich_sessions(db, [active])[0] if active else None,
            "trend": trend,
            "day": day_name,
        }
    )


@bp.get("/students")
@auth_required(["teacher"])
def students():
    teacher = current_user()
    class_ids = _assigned_class_ids(teacher["_id"])
    if not class_ids:
        return jsonify(
            {"success": True, "items": [], "total": 0, "page": 1, "limit": 25, "pages": 1, "classes": []}
        )
    query: dict = {"classId": {"$in": class_ids}}
    class_id = to_object_id(request.args.get("classId"))
    if class_id:
        if class_id not in class_ids:
            return error("You do not teach this class", 403)
        query["classId"] = class_id
    status = request.args.get("status")
    query["status"] = status if status in ("active", "inactive") else "active"
    q = clean_str(request.args.get("q"), 100)
    if q:
        regex = re.compile(re.escape(q), re.IGNORECASE)
        query["$or"] = [
            {"studentName": regex},
            {"studentId": regex},
            {"email": regex},
        ]
    page, limit = pagination()
    total = col("students").count_documents(query)
    items = list(
        col("students")
        .find(query)
        .sort("studentId", 1)
        .skip((page - 1) * limit)
        .limit(limit)
    )
    classes = list(col("classes").find({"_id": {"$in": class_ids}}).sort("name", 1))
    return jsonify(
        {
            "success": True,
            "items": enrich_students(col("students").database, items),
            "total": total,
            "page": page,
            "limit": limit,
            "pages": max(1, (total + limit - 1) // limit),
            "classes": [
                {"id": str(c["_id"]), "name": c.get("name"), "code": c.get("code")}
                for c in classes
            ],
        }
    )


@bp.get("/timetable")
@auth_required(["teacher"])
def timetable():
    teacher = current_user()
    db = col("timetable").database
    entries = col("timetable").find({"teacherId": teacher["_id"]})
    items = enrich_timetable(db, entries)
    items.sort(
        key=lambda x: (
            DAYS.index(x["day"]) if x.get("day") in DAYS else 99,
            x.get("startTime") or "",
        )
    )
    day_today = date.today().strftime("%A")
    return jsonify(
        {
            "success": True,
            "items": items,
            "days": DAYS,
            "today": day_today,
        }
    )


@bp.get("/sessions")
@auth_required(["teacher"])
def list_sessions():
    teacher = current_user()
    page, limit = pagination(50)
    query: dict = {"teacherId": teacher["_id"]}
    for key in ("classId", "subjectId"):
        oid = to_object_id(request.args.get(key))
        if oid:
            query[key] = oid
    status = request.args.get("status")
    if status in ("active", "completed", "cancelled"):
        query["status"] = status
    if request.args.get("date"):
        query["date"] = request.args["date"]
    else:
        try:
            date_from = parse_date(request.args.get("dateFrom"), "From date")
            date_to = parse_date(request.args.get("dateTo"), "To date")
        except ValueError as exc:
            return error(str(exc))
        if date_from or date_to:
            match = {}
            if date_from:
                match["$gte"] = date_from
            if date_to:
                match["$lte"] = date_to
            query["date"] = match
    total = col("lecture_sessions").count_documents(query)
    sessions = list(
        col("lecture_sessions")
        .find(query)
        .sort([("date", -1), ("startTime", -1)])
        .skip((page - 1) * limit)
        .limit(limit)
    )
    return jsonify(
        {
            "success": True,
            "items": enrich_sessions(col("lecture_sessions").database, sessions),
            "total": total,
            "page": page,
            "limit": limit,
            "pages": max(1, (total + limit - 1) // limit),
        }
    )


@bp.post("/sessions")
@auth_required(["teacher"])
def create_session():
    data = json_body()
    try:
        session = create_lecture_session(
            col("lecture_sessions").database,
            current_user(),
            data.get("classId"),
            data.get("subjectId"),
            data.get("date"),
            data.get("startTime"),
            data.get("endTime"),
            data.get("topic"),
            data.get("room"),
        )
    except SessionError as exc:
        return error(str(exc), exc.status)
    return jsonify(
        {
            "success": True,
            "session": enrich_sessions(col("lecture_sessions").database, [session])[0],
        }
    ), 201


@bp.get("/sessions/<session_id>")
@auth_required(["teacher"])
def get_session(session_id):
    session, session_error = _teacher_session(session_id, current_user())
    if session_error:
        return session_error
    return jsonify({"success": True, **_detail(session)})


@bp.post("/sessions/<session_id>/recognize")
@auth_required(["teacher"])
def recognize(session_id):
    teacher = current_user()
    session, session_error = _teacher_session(session_id, teacher)
    if session_error:
        return session_error
    if session["status"] != "active":
        return error("Face recognition is only available while the session is active")

    data = json_body()
    image = data.get("image")
    if not isinstance(image, str) or not image.strip():
        return error("A camera image is required")

    records = list(col("attendance_records").find({"sessionId": session["_id"]}))
    roster_ids = [r["studentRecordId"] for r in records]
    roster = list(
        col("students").find(
            {"_id": {"$in": roster_ids}, "status": "active"},
            {
                "studentId": 1,
                "studentName": 1,
                "embeddings": 1,
                "embedding": 1,
            },
        )
    )
    face_students = [s for s in roster if s.get("embeddings") or s.get("embedding")]
    if not face_students:
        return error(
            "No student in this class has a registered face yet. "
            "Ask the administrator to register faces.",
            400,
        )

    try:
        results = recognize_students(image, face_students)
    except FaceServiceError as exc:
        return error(str(exc), exc.status)

    record_map = {r["studentRecordId"]: r for r in records}
    now = utcnow()
    newly_marked = []
    for result in results:
        match = result.get("match")
        if not match:
            continue
        student_oid = to_object_id(match["studentRecordId"])
        record = record_map.get(student_oid)
        if not record:
            result["status"] = "no_match"
            result["message"] = "Face matched a student outside this roster"
            result["match"] = None
            continue
        if record.get("status") == "present":
            result["status"] = "already_marked"
            result["message"] = "Already marked present"
            result["markedAt"] = (
                record.get("markedAt").isoformat()
                if record.get("markedAt")
                else None
            )
            continue
        col("attendance_records").update_one(
            {"_id": record["_id"]},
            {
                "$set": {
                    "status": "present",
                    "method": "face",
                    "faceDistance": result.get("distance"),
                    "markedAt": now,
                    "markedBy": teacher["_id"],
                    "updatedAt": now,
                }
            },
        )
        record["status"] = "present"
        record["markedAt"] = now
        result["status"] = "marked"
        result["message"] = "Marked present"
        result["markedAt"] = now.isoformat()
        newly_marked.append(match)

    if newly_marked:
        present = col("attendance_records").count_documents(
            {"sessionId": session["_id"], "status": "present"}
        )
        total = col("attendance_records").count_documents(
            {"sessionId": session["_id"]}
        )
        col("lecture_sessions").update_one(
            {"_id": session["_id"]},
            {
                "$set": {
                    "presentCount": present,
                    "absentCount": max(0, total - present),
                    "totalStudents": total,
                    "attendancePercentage": round((present / total) * 100, 2)
                    if total
                    else 0,
                    "updatedAt": now,
                }
            },
        )
        record_audit(
            teacher,
            "attendance.face_mark",
            "lecture_session",
            session["_id"],
            meta={"students": newly_marked, "count": len(newly_marked)},
        )

    updated_session = col("lecture_sessions").find_one({"_id": session["_id"]})
    return jsonify(
        {
            "success": True,
            "results": results,
            "newlyMarked": len(newly_marked),
            "session": enrich_sessions(
                col("lecture_sessions").database, [updated_session]
            )[0],
        }
    )


@bp.patch("/sessions/<session_id>/records/<record_id>")
@auth_required(["teacher"])
def manual_mark(session_id, record_id):
    teacher = current_user()
    session, session_error = _teacher_session(session_id, teacher)
    if session_error:
        return session_error
    data = json_body()
    status = clean_str(data.get("status"), 20)
    if status not in ("present", "absent"):
        return error("Status must be present or absent")
    record_oid = to_object_id(record_id)
    record = (
        col("attendance_records").find_one(
            {"_id": record_oid, "sessionId": session["_id"]}
        )
        if record_oid
        else None
    )
    if not record:
        return error("Attendance record not found in this session", 404)

    if session["status"] == "completed":
        reason = clean_str(data.get("reason"), 300)
        try:
            updated = update_attendance_record(
                col("attendance_records").database,
                teacher,
                record_oid,
                status,
                reason,
                clean_str(data.get("note"), 300) or None,
            )
        except SessionError as exc:
            return error(str(exc), exc.status)
        return jsonify({"success": True, "record": doc_out(updated)})

    if session["status"] == "cancelled":
        return error("Attendance cannot be changed in a cancelled session")

    now = utcnow()
    note = clean_str(data.get("note"), 300) or "Marked manually during the live session"
    col("attendance_records").update_one(
        {"_id": record["_id"]},
        {
            "$set": {
                "status": status,
                "method": "manual",
                "markedAt": now,
                "markedBy": teacher["_id"],
                "note": note,
                "updatedAt": now,
            }
        },
    )
    present = col("attendance_records").count_documents(
        {"sessionId": session["_id"], "status": "present"}
    )
    total = col("attendance_records").count_documents({"sessionId": session["_id"]})
    col("lecture_sessions").update_one(
        {"_id": session["_id"]},
        {
            "$set": {
                "presentCount": present,
                "absentCount": max(0, total - present),
                "totalStudents": total,
                "attendancePercentage": round((present / total) * 100, 2)
                if total
                else 0,
                "updatedAt": now,
            }
        },
    )
    updated = col("attendance_records").find_one({"_id": record["_id"]})
    record_audit(
        teacher,
        "attendance.manual_mark",
        "attendance_record",
        record["_id"],
        before=record,
        after=updated,
        reason=note,
        meta={"rollNo": record.get("rollNo")},
    )
    return jsonify({"success": True, "record": doc_out(updated)})


@bp.patch("/sessions/<session_id>")
@auth_required(["teacher"])
def close_session(session_id):
    teacher = current_user()
    session, session_error = _teacher_session(session_id, teacher)
    if session_error:
        return session_error
    data = json_body()
    action = clean_str(data.get("action") or data.get("status"), 20).lower()
    try:
        if action in ("complete", "completed"):
            complete_session(
                col("lecture_sessions").database,
                teacher,
                session["_id"],
                data.get("reason"),
            )
        elif action in ("cancel", "cancelled"):
            cancel_session(
                col("lecture_sessions").database,
                teacher,
                session["_id"],
                data.get("reason"),
            )
        else:
            return error("Action must be complete or cancel")
    except SessionError as exc:
        return error(str(exc), exc.status)
    refreshed = col("lecture_sessions").find_one({"_id": session["_id"]})
    return jsonify({"success": True, **_detail(refreshed)})


@bp.get("/reports/attendance")
@auth_required(["teacher"])
def reports():
    teacher = current_user()
    subject_id = to_object_id(request.args.get("subjectId"))
    subject = col("subjects").find_one({"_id": subject_id}) if subject_id else None
    if not subject or subject.get("teacherId") != teacher["_id"]:
        return error("Select one of your assigned subjects", 403)
    try:
        date_from = parse_date(request.args.get("dateFrom"), "From date")
        date_to = parse_date(request.args.get("dateTo"), "To date")
    except ValueError as exc:
        return error(str(exc))
    report = class_report(
        col("classes").database,
        subject["classId"],
        subject["_id"],
        date_from,
        date_to,
    )
    return jsonify({"success": True, "report": report})


@bp.get("/reports/shortage")
@auth_required(["teacher"])
def shortage():
    teacher = current_user()
    subject_id = to_object_id(request.args.get("subjectId"))
    subject = col("subjects").find_one({"_id": subject_id}) if subject_id else None
    if not subject or subject.get("teacherId") != teacher["_id"]:
        return error("Select one of your assigned subjects", 403)
    try:
        date_from = parse_date(request.args.get("dateFrom"), "From date")
        date_to = parse_date(request.args.get("dateTo"), "To date")
    except ValueError as exc:
        return error(str(exc))
    report = class_report(
        col("classes").database,
        subject["classId"],
        subject["_id"],
        date_from,
        date_to,
    )
    return jsonify(
        {"success": True, "items": report["shortageStudents"], "report": report}
    )


@bp.get("/reports/export")
@auth_required(["teacher"])
def export():
    teacher = current_user()
    subject_id = to_object_id(request.args.get("subjectId"))
    subject = col("subjects").find_one({"_id": subject_id}) if subject_id else None
    if not subject or subject.get("teacherId") != teacher["_id"]:
        return error("Select one of your assigned subjects", 403)
    try:
        date_from = parse_date(request.args.get("dateFrom"), "From date")
        date_to = parse_date(request.args.get("dateTo"), "To date")
    except ValueError as exc:
        return error(str(exc))
    report = class_report(
        col("classes").database,
        subject["classId"],
        subject["_id"],
        date_from,
        date_to,
    )
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Class",
            "Subject",
            "Roll No",
            "Student",
            "Conducted",
            "Attended",
            "Absent",
            "Percentage",
            "Status",
        ]
    )
    for row in report["students"]:
        writer.writerow(
            [
                report["className"],
                f"{subject.get('code')} - {subject.get('name')}",
                row["studentId"],
                row["studentName"],
                row["conducted"],
                row["attended"],
                row["absent"],
                row["percentage"],
                "Shortage" if row["isShortage"] else "OK",
            ]
        )
    return Response(
        buffer.getvalue(),
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename={subject.get('code', 'subject')}-attendance-{date.today().isoformat()}.csv"
        },
    )
