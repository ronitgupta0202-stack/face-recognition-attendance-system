"""Helpers to resolve related documents for API responses."""
from __future__ import annotations

from .db import to_jsonable


def _by_ids(db, collection: str, ids, projection=None) -> dict:
    ids = [i for i in ids if i]
    if not ids:
        return {}
    return {
        doc["_id"]: doc
        for doc in db[collection].find({"_id": {"$in": list(set(ids))}}, projection or {})
    }


def enrich_sessions(db, sessions) -> list[dict]:
    sessions = list(sessions)
    classes = _by_ids(
        db, "classes", [s.get("classId") for s in sessions], {"name": 1, "code": 1}
    )
    subjects = _by_ids(
        db, "subjects", [s.get("subjectId") for s in sessions], {"name": 1, "code": 1}
    )
    teachers = _by_ids(
        db,
        "users",
        [s.get("teacherId") for s in sessions],
        {"name": 1, "email": 1, "employeeId": 1},
    )

    enriched = []
    for session in sessions:
        item = dict(session)
        item["id"] = str(session["_id"])
        item["classId"] = str(session["classId"]) if session.get("classId") else None
        item["subjectId"] = (
            str(session["subjectId"]) if session.get("subjectId") else None
        )
        item["teacherId"] = (
            str(session["teacherId"]) if session.get("teacherId") else None
        )
        klass = classes.get(session.get("classId"))
        subject = subjects.get(session.get("subjectId"))
        teacher = teachers.get(session.get("teacherId"))
        item["className"] = klass.get("name") if klass else None
        item["classCode"] = klass.get("code") if klass else None
        item["subjectName"] = subject.get("name") if subject else None
        item["subjectCode"] = subject.get("code") if subject else None
        item["teacherName"] = (teacher.get("name") if teacher else None) or "Unassigned"
        item.pop("_id", None)
        enriched.append(to_jsonable(item))
    return enriched


def enrich_students(db, students) -> list[dict]:
    students = list(students)
    classes = _by_ids(
        db, "classes", [s.get("classId") for s in students], {"name": 1, "code": 1}
    )
    student_ids = [s["_id"] for s in students]
    linked = {}
    if student_ids:
        for user in db.users.find(
            {"studentRecordId": {"$in": student_ids}},
            {"studentRecordId": 1, "email": 1, "status": 1},
        ):
            linked[user["studentRecordId"]] = user

    out = []
    for student in students:
        item = dict(student)
        item["id"] = str(student["_id"])
        item["classId"] = str(student["classId"]) if student.get("classId") else None
        klass = classes.get(student.get("classId"))
        item["className"] = klass.get("name") if klass else None
        item["classCode"] = klass.get("code") if klass else None
        account = linked.get(student["_id"])
        item["hasAccount"] = bool(account)
        item["hasFace"] = bool(student.get("embeddings") or student.get("embedding"))
        item.pop("embeddings", None)
        item.pop("embedding", None)
        item.pop("_id", None)
        out.append(to_jsonable(item))
    return out


def enrich_timetable(db, entries) -> list[dict]:
    entries = list(entries)
    classes = _by_ids(
        db, "classes", [e.get("classId") for e in entries], {"name": 1, "code": 1}
    )
    subjects = _by_ids(
        db, "subjects", [e.get("subjectId") for e in entries], {"name": 1, "code": 1}
    )
    teachers = _by_ids(
        db, "users", [e.get("teacherId") for e in entries], {"name": 1}
    )
    out = []
    for entry in entries:
        item = dict(entry)
        item["id"] = str(entry["_id"])
        item["classId"] = str(entry["classId"]) if entry.get("classId") else None
        item["subjectId"] = (
            str(entry["subjectId"]) if entry.get("subjectId") else None
        )
        item["teacherId"] = (
            str(entry["teacherId"]) if entry.get("teacherId") else None
        )
        klass = classes.get(entry.get("classId"))
        subject = subjects.get(entry.get("subjectId"))
        teacher = teachers.get(entry.get("teacherId"))
        item["className"] = klass.get("name") if klass else None
        item["classCode"] = klass.get("code") if klass else None
        item["subjectName"] = subject.get("name") if subject else None
        item["subjectCode"] = subject.get("code") if subject else None
        item["teacherName"] = teacher.get("name") if teacher else None
        item.pop("_id", None)
        out.append(to_jsonable(item))
    return out


def enrich_subjects(db, subjects) -> list[dict]:
    subjects = list(subjects)
    classes = _by_ids(
        db, "classes", [s.get("classId") for s in subjects], {"name": 1, "code": 1}
    )
    teachers = _by_ids(
        db,
        "users",
        [s.get("teacherId") for s in subjects],
        {"name": 1, "email": 1, "employeeId": 1},
    )
    out = []
    for subject in subjects:
        item = dict(subject)
        item["id"] = str(subject["_id"])
        item["classId"] = str(subject["classId"]) if subject.get("classId") else None
        item["teacherId"] = (
            str(subject["teacherId"]) if subject.get("teacherId") else None
        )
        klass = classes.get(subject.get("classId"))
        teacher = teachers.get(subject.get("teacherId"))
        item["className"] = klass.get("name") if klass else None
        item["classCode"] = klass.get("code") if klass else None
        item["teacherName"] = (teacher.get("name") if teacher else None) or "Unassigned"
        item.pop("_id", None)
        out.append(to_jsonable(item))
    return out
