"""Command line maintenance tasks.

Examples:
    python manage.py init-db
    python manage.py create-admin --name "System Admin" --email admin@example.com
    python manage.py seed-demo
    python manage.py warmup-face
"""
from __future__ import annotations

import argparse
import base64
import os
import random
import secrets
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

os.environ.setdefault("FACE_WARMUP", "0")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app import create_app  # noqa: E402
from core.audit import record_audit  # noqa: E402
from core.db import col, get_threshold, to_object_id, utcnow  # noqa: E402
from core.security import hash_password  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parent.parent
TRAINING_DIR = PROJECT_ROOT / "TrainingImage"


def _find_admin():
    return col("users").find_one({"role": "admin", "status": "active"})


def cmd_init_db(_args):
    create_app()
    print("Database indexes and default settings are ready.")


def _password_from_arg(password: str | None) -> str:
    if password:
        return password
    return f"Tmp{secrets.token_hex(5)}9"


def cmd_create_admin(args):
    create_app()
    email = args.email.strip().lower()
    existing = col("users").find_one({"email": email})
    password = _password_from_arg(args.password)
    now = utcnow()
    if existing:
        if existing.get("role") != "admin":
            print(f"Error: {email} belongs to a {existing.get('role')} account.")
            return 1
        col("users").update_one(
            {"_id": existing["_id"]},
            {
                "$set": {
                    "name": args.name or existing.get("name"),
                    "passwordHash": hash_password(password),
                    "status": "active",
                    "updatedAt": now,
                }
            },
        )
        record_audit(None, "admin.password_reset", "user", existing["_id"])
        print(f"Admin updated: {email}")
    else:
        result = col("users").insert_one(
            {
                "name": args.name or "Administrator",
                "email": email,
                "passwordHash": hash_password(password),
                "role": "admin",
                "status": "active",
                "studentRecordId": None,
                "employeeId": None,
                "department": "Administration",
                "createdBy": None,
                "createdAt": now,
                "updatedAt": now,
                "lastLoginAt": None,
                "mustChangePassword": False,
            }
        )
        record_audit(None, "admin.create", "user", result.inserted_id)
        print(f"Admin created: {email}")
    print(f"Password: {password}")
    return 0


def cmd_warmup(_args):
    create_app()
    from core.face import model_manager

    print("Loading MTCNN and Facenet512 models. This can take a minute...")
    model_manager.ensure_ready()
    print("Face models are ready.")


DEMO_USERS = [
    ("admin@campus.edu", "Admin@12345", "Dr. Meera Kapoor", "admin", "ADM-001", "Administration"),
    ("anita@campus.edu", "Teacher@12345", "Dr. Anita Sharma", "teacher", "T-101", "Computer Science"),
    ("rajesh@campus.edu", "Teacher@12345", "Prof. Rajesh Verma", "teacher", "T-102", "Information Technology"),
    ("neha@campus.edu", "Teacher@12345", "Prof. Neha Iyer", "teacher", "T-103", "Computer Science"),
]

FACE_STUDENTS = [
    ("1231_ronit", "1231-RN", "Ronit Gupta", "student@campus.edu", "Computer Science"),
    ("04372_durvesh", "04372", "Durvesh Patil", "04372@student.campus.edu", "Computer Science"),
    ("1231_ga", "1231-GA", "Gauri Nair", "1231ga@student.campus.edu", "Computer Science"),
    ("1233_atharv", "1233", "Atharv Joshi", "1233@student.campus.edu", "Computer Science"),
    ("1234_durvesh", "1234", "Durvesh Kadam", "1234@student.campus.edu", "Computer Science"),
    ("1352_om", "1352", "Om Sable", "1352@student.campus.edu", "Computer Science"),
    ("142_vedant", "142", "Vedant Rao", "142@student.campus.edu", "Computer Science"),
    ("5215_om", "5215", "Om Pawar", "5215@student.campus.edu", "Computer Science"),
    ("77511_dmd", "77511", "D. M. Deshmukh", "77511@student.campus.edu", "Computer Science"),
]

EXTRA_STUDENTS = [
    ("CSE-3A", "2101", "Aarav Mehta", "aarav.mehta@student.campus.edu"),
    ("CSE-3A", "2102", "Ishita Singh", "ishita.singh@student.campus.edu"),
    ("CSE-3A", "2103", "Kabir Khan", "kabir.khan@student.campus.edu"),
    ("IT-5A", "IT501", "Priya Nair", "priya.nair@student.campus.edu"),
    ("IT-5A", "IT502", "Arjun Rao", "arjun.rao@student.campus.edu"),
    ("IT-5A", "IT503", "Sana Shaikh", "sana.shaikh@student.campus.edu"),
    ("IT-5A", "IT504", "Dev Patel", "dev.patel@student.campus.edu"),
    ("IT-5A", "IT505", "Riya Kulkarni", "riya.kulkarni@student.campus.edu"),
    ("IT-5A", "IT506", "Aditya Menon", "aditya.menon@student.campus.edu"),
]

DEMO_PASSWORD = "Student@12345"

TOPICS = {
    "CS301": ["Arrays and complexity", "Linked lists", "Stacks and queues", "Trees and traversal", "Graphs", "Hashing", "Sorting algorithms", "Recursion practice"],
    "CS302": ["ER modelling", "Normalisation", "SQL joins", "Indexes and query plans", "Transactions", "Concurrency control", "Recovery", "NoSQL overview"],
    "CS303": ["Process scheduling", "Threads and locks", "Deadlocks", "Memory management", "Virtual memory", "File systems", "I/O systems", "Case study"],
    "IT501": ["HTML and semantics", "CSS layout", "JavaScript events", "Fetch and APIs", "React fundamentals", "State management", "Testing", "Deployment"],
    "IT502": ["Cloud models", "Virtualisation", "Containers", "Object storage", "Load balancing", "Auto scaling", "Monitoring", "Cost management"],
}


def _demo_date_range(weeks: int = 4) -> list[date]:
    days = []
    today = date.today()
    cursor = today - timedelta(days=weeks * 7)
    while cursor < today:
        if cursor.weekday() < 5:
            days.append(cursor)
        cursor += timedelta(days=1)
    return days


def _load_face_embeddings(folder: Path) -> tuple[list[list[float]], str | None]:
    try:
        from core.face import extract_embeddings_from_images

        files = sorted(
            [p for p in folder.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"}],
            key=lambda path: path.stat().st_size,
            reverse=True,
        )[:8]
        if not files:
            return [], "no images"
        images = [
            "data:image/jpeg;base64,"
            + base64.b64encode(file.read_bytes()).decode("ascii")
            for file in files
        ]
        embeddings, errors = extract_embeddings_from_images(
            images, allow_precropped=True
        )
        if len(embeddings) < 2:
            return embeddings, "; ".join(errors)
        return embeddings, None
    except Exception as exc:  # model might not be available
        return [], str(exc)


def cmd_seed_demo(args):
    create_app()
    from core.face import FaceServiceError, model_manager

    marker = col("settings").find_one({"key": "demo_seeded"})
    if marker and not args.reset:
        print("Demo data already exists. Use --reset to rebuild it.")
        return 0

    if args.reset:
        for name in (
            "attendance_records",
            "lecture_sessions",
            "timetable",
            "subjects",
            "students",
            "classes",
            "auth_sessions",
            "audit_logs",
            "users",
        ):
            col(name).delete_many({})
        col("settings").delete_many({"key": {"$in": ["demo_seeded"]}})
        print("Existing application collections cleared.")

    now = utcnow()
    admin = col("users").find_one({"email": DEMO_USERS[0][0]})
    if not admin:
        result = col("users").insert_one(
            {
                "name": DEMO_USERS[0][2],
                "email": DEMO_USERS[0][0],
                "passwordHash": hash_password(DEMO_USERS[0][1]),
                "role": "admin",
                "status": "active",
                "studentRecordId": None,
                "employeeId": DEMO_USERS[0][4],
                "department": DEMO_USERS[0][5],
                "createdBy": None,
                "createdAt": now,
                "updatedAt": now,
                "lastLoginAt": None,
            }
        )
        admin = col("users").find_one({"_id": result.inserted_id})

    teachers = {}
    for email, password, name, role, employee_id, department in DEMO_USERS[1:]:
        existing = col("users").find_one({"email": email})
        if existing:
            teachers[email] = existing
            continue
        result = col("users").insert_one(
            {
                "name": name,
                "email": email,
                "passwordHash": hash_password(password),
                "role": role,
                "status": "active",
                "studentRecordId": None,
                "employeeId": employee_id,
                "department": department,
                "createdBy": admin["_id"],
                "createdAt": now,
                "updatedAt": now,
                "lastLoginAt": None,
            }
        )
        teachers[email] = col("users").find_one({"_id": result.inserted_id})

    classes = {}
    class_defs = [
        ("CSE-3A", "B.Tech CSE - Semester 3 (A)", "Computer Science", 3, "A", "2025-26"),
        ("IT-5A", "B.Tech IT - Semester 5 (A)", "Information Technology", 5, "A", "2025-26"),
    ]
    for code, name, department, semester, section, year in class_defs:
        existing = col("classes").find_one({"code": code})
        if existing:
            classes[code] = existing
            continue
        result = col("classes").insert_one(
            {
                "code": code,
                "name": name,
                "department": department,
                "semester": semester,
                "section": section,
                "academicYear": year,
                "status": "active",
                "createdBy": admin["_id"],
                "createdAt": now,
                "updatedAt": now,
            }
        )
        classes[code] = col("classes").find_one({"_id": result.inserted_id})

    subjects_defs = [
        ("CS301", "Data Structures", "CSE-3A", "anita@campus.edu", 3, "4", "Room 301"),
        ("CS302", "Database Management Systems", "CSE-3A", "rajesh@campus.edu", 3, "4", "Room 302"),
        ("CS303", "Operating Systems", "CSE-3A", "neha@campus.edu", 3, "4", "Room 303"),
        ("IT501", "Web Technologies", "IT-5A", "anita@campus.edu", 5, "3", "Lab 2"),
        ("IT502", "Cloud Computing", "IT-5A", "rajesh@campus.edu", 5, "3", "Lab 3"),
    ]
    subjects = {}
    for code, name, class_code, teacher_email, semester, credits, room in subjects_defs:
        existing = col("subjects").find_one({"code": code})
        if existing:
            subjects[code] = existing
            continue
        result = col("subjects").insert_one(
            {
                "code": code,
                "name": name,
                "classId": classes[class_code]["_id"],
                "teacherId": teachers[teacher_email]["_id"],
                "semester": semester,
                "credits": credits,
                "room": room,
                "description": f"Semester {semester} core subject",
                "status": "active",
                "createdBy": admin["_id"],
                "createdAt": now,
                "updatedAt": now,
            }
        )
        subjects[code] = col("subjects").find_one({"_id": result.inserted_id})

    timetable_defs = [
        ("CSE-3A", "CS301", "Monday", "09:00", "10:00"),
        ("CSE-3A", "CS302", "Monday", "10:00", "11:00"),
        ("CSE-3A", "CS303", "Monday", "11:15", "12:15"),
        ("CSE-3A", "CS301", "Tuesday", "09:00", "10:00"),
        ("CSE-3A", "CS303", "Tuesday", "10:00", "11:00"),
        ("CSE-3A", "CS302", "Wednesday", "09:00", "10:00"),
        ("CSE-3A", "CS301", "Wednesday", "10:00", "11:00"),
        ("CSE-3A", "CS303", "Wednesday", "11:15", "12:15"),
        ("CSE-3A", "CS303", "Thursday", "09:00", "10:00"),
        ("CSE-3A", "CS302", "Thursday", "10:00", "11:00"),
        ("CSE-3A", "CS301", "Friday", "09:00", "10:00"),
        ("CSE-3A", "CS302", "Friday", "10:00", "11:00"),
        ("CSE-3A", "CS303", "Friday", "11:15", "12:15"),
        ("IT-5A", "IT501", "Monday", "13:00", "14:00"),
        ("IT-5A", "IT502", "Monday", "14:00", "15:00"),
        ("IT-5A", "IT502", "Tuesday", "13:00", "14:00"),
        ("IT-5A", "IT501", "Tuesday", "14:00", "15:00"),
        ("IT-5A", "IT501", "Wednesday", "13:00", "14:00"),
        ("IT-5A", "IT501", "Thursday", "13:00", "14:00"),
        ("IT-5A", "IT502", "Thursday", "14:00", "15:00"),
        ("IT-5A", "IT502", "Friday", "13:00", "14:00"),
    ]
    if col("timetable").count_documents({}) == 0:
        col("timetable").insert_many(
            [
                {
                    "classId": classes[class_code]["_id"],
                    "subjectId": subjects[code]["_id"],
                    "teacherId": subjects[code]["teacherId"],
                    "day": day,
                    "startTime": start,
                    "endTime": end,
                    "room": subjects[code].get("room"),
                    "createdBy": admin["_id"],
                    "createdAt": now,
                    "updatedAt": now,
                }
                for class_code, code, day, start, end in timetable_defs
            ]
        )

    # Students
    class_students: dict[str, list] = {"CSE-3A": [], "IT-5A": []}
    face_lookup = {}
    for folder, roll, name, email, department in FACE_STUDENTS:
        face_lookup[roll] = folder
        existing = col("students").find_one({"studentId": roll})
        if existing:
            class_students["CSE-3A"].append(existing)
            continue
        result = col("students").insert_one(
            {
                "studentId": roll,
                "studentName": name,
                "email": email,
                "phone": None,
                "gender": None,
                "dob": None,
                "department": department,
                "semester": "3",
                "section": "A",
                "classId": classes["CSE-3A"]["_id"],
                "guardianName": None,
                "guardianPhone": None,
                "address": None,
                "admissionYear": "2024",
                "status": "active",
                "embeddings": [],
                "faceRegisteredAt": None,
                "faceImageCount": 0,
                "createdBy": admin["_id"],
                "createdAt": now,
                "updatedAt": now,
            }
        )
        student = col("students").find_one({"_id": result.inserted_id})
        class_students["CSE-3A"].append(student)
        if not col("users").find_one({"email": email}):
            col("users").insert_one(
                {
                    "name": name,
                    "email": email,
                    "passwordHash": hash_password(DEMO_PASSWORD),
                    "role": "student",
                    "status": "active",
                    "studentRecordId": student["_id"],
                    "employeeId": None,
                    "department": department,
                    "createdBy": admin["_id"],
                    "createdAt": now,
                    "updatedAt": now,
                    "lastLoginAt": None,
                    "mustChangePassword": False,
                }
            )

    for class_code, roll, name, email in EXTRA_STUDENTS:
        existing = col("students").find_one({"studentId": roll})
        if existing:
            class_students[class_code].append(existing)
            continue
        semester = "3" if class_code == "CSE-3A" else "5"
        result = col("students").insert_one(
            {
                "studentId": roll,
                "studentName": name,
                "email": email,
                "phone": None,
                "gender": None,
                "dob": None,
                "department": (
                    "Computer Science"
                    if class_code == "CSE-3A"
                    else "Information Technology"
                ),
                "semester": semester,
                "section": "A",
                "classId": classes[class_code]["_id"],
                "guardianName": None,
                "guardianPhone": None,
                "address": None,
                "admissionYear": "2024",
                "status": "active",
                "embeddings": [],
                "faceRegisteredAt": None,
                "faceImageCount": 0,
                "createdBy": admin["_id"],
                "createdAt": now,
                "updatedAt": now,
            }
        )
        student = col("students").find_one({"_id": result.inserted_id})
        class_students[class_code].append(student)
        if not col("users").find_one({"email": email}):
            col("users").insert_one(
                {
                    "name": name,
                    "email": email,
                    "passwordHash": hash_password(DEMO_PASSWORD),
                    "role": "student",
                    "status": "active",
                    "studentRecordId": student["_id"],
                    "employeeId": None,
                    "department": student["department"],
                    "createdBy": admin["_id"],
                    "createdAt": now,
                    "updatedAt": now,
                    "lastLoginAt": None,
                    "mustChangePassword": False,
                }
            )

    # Face embeddings from the project's real TrainingImage photos
    if not args.no_faces:
        if not TRAINING_DIR.exists():
            print("TrainingImage folder not found, skipping face import.")
        else:
            print("Preparing face models for demo embeddings...")
            try:
                model_manager.ensure_ready()
                for roll, folder_name in face_lookup.items():
                    student = col("students").find_one({"studentId": roll})
                    if not student or student.get("embeddings"):
                        continue
                    folder = TRAINING_DIR / folder_name
                    if not folder.exists():
                        continue
                    embeddings, error = _load_face_embeddings(folder)
                    if embeddings:
                        col("students").update_one(
                            {"_id": student["_id"]},
                            {
                                "$set": {
                                    "embeddings": embeddings,
                                    "faceRegisteredAt": utcnow(),
                                    "faceImageCount": len(embeddings),
                                    "updatedAt": utcnow(),
                                }
                            },
                        )
                        print(f"  Face registered: {roll} ({len(embeddings)} images)")
                    else:
                        print(f"  Face skipped: {roll} - {error}")
            except FaceServiceError as exc:
                print(f"Face import skipped: {exc}")

    # Completed sessions over the last four weeks
    all_timetable = list(col("timetable").find())
    by_class_day = {}
    for entry in all_timetable:
        by_class_day.setdefault((entry["classId"], entry["day"]), []).append(entry)

    rng = random.Random(20260214)
    performance = {}
    for class_code, roster in class_students.items():
        for index, student in enumerate(roster):
            if student["studentId"] == "1231-RN":
                performance[student["_id"]] = 0.68
            elif index % 5 == 0:
                performance[student["_id"]] = 0.55
            elif index % 5 == 1:
                performance[student["_id"]] = 0.70
            elif index % 5 == 2:
                performance[student["_id"]] = 0.85
            elif index % 5 == 3:
                performance[student["_id"]] = 0.92
            else:
                performance[student["_id"]] = 0.62

    if col("lecture_sessions").count_documents({"status": "completed"}) == 0:
        day_names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
        session_docs = []
        attendance_docs = []
        for class_code, roster in class_students.items():
            klass = classes[class_code]
            for session_date in _demo_date_range(weeks=4):
                day = day_names[session_date.weekday()]
                for entry in by_class_day.get((klass["_id"], day), []):
                    subject = col("subjects").find_one({"_id": entry["subjectId"]})
                    if not subject:
                        continue
                    session_start = datetime.combine(
                        session_date,
                        time.fromisoformat(entry["startTime"]),
                        tzinfo=timezone.utc,
                    )
                    topics = TOPICS.get(subject["code"], ["Lecture"])
                    topic = topics[session_date.toordinal() % len(topics)]
                    session_id = col("lecture_sessions").insert_one(
                        {
                            "classId": klass["_id"],
                            "subjectId": subject["_id"],
                            "teacherId": subject["teacherId"],
                            "date": session_date.isoformat(),
                            "startTime": entry["startTime"],
                            "endTime": entry["endTime"],
                            "topic": topic,
                            "room": subject.get("room"),
                            "status": "completed",
                            "totalStudents": len(roster),
                            "presentCount": 0,
                            "absentCount": 0,
                            "attendancePercentage": 0.0,
                            "createdBy": subject["teacherId"],
                            "createdAt": session_start,
                            "updatedAt": session_start + timedelta(minutes=60),
                            "completedAt": session_start + timedelta(minutes=60),
                            "completedBy": subject["teacherId"],
                        }
                    ).inserted_id
                    present = 0
                    for student in roster:
                        chance = performance.get(student["_id"], 0.75)
                        if rng.random() < chance:
                            status = "present"
                            present += 1
                            method = "face" if rng.random() < 0.85 else "manual"
                            marked_at = session_start + timedelta(
                                minutes=rng.randint(1, 20)
                            )
                            face_distance = round(rng.uniform(0.22, 0.48), 3)
                        else:
                            status = "absent"
                            method = None
                            marked_at = None
                            face_distance = None
                        attendance_docs.append(
                            {
                                "sessionId": session_id,
                                "studentRecordId": student["_id"],
                                "rollNo": student["studentId"],
                                "studentName": student["studentName"],
                                "classId": klass["_id"],
                                "subjectId": subject["_id"],
                                "teacherId": subject["teacherId"],
                                "date": session_date.isoformat(),
                                "startTime": entry["startTime"],
                                "status": status,
                                "method": method,
                                "faceDistance": face_distance,
                                "markedAt": marked_at,
                                "markedBy": subject["teacherId"] if status == "present" else None,
                                "note": None,
                                "createdAt": session_start,
                                "updatedAt": marked_at or session_start,
                            }
                        )
                    total = len(roster)
                    col("lecture_sessions").update_one(
                        {"_id": session_id},
                        {
                            "$set": {
                                "presentCount": present,
                                "absentCount": total - present,
                                "attendancePercentage": round(present / total * 100, 2)
                                if total
                                else 0,
                            }
                        },
                    )
        if attendance_docs:
            col("attendance_records").insert_many(attendance_docs, ordered=False)
        print(f"Created {col('lecture_sessions').count_documents({})} sessions")

    # One live session today for the teacher demo
    today = date.today()
    existing_active = col("lecture_sessions").find_one(
        {"status": "active", "date": today.isoformat()}
    )
    if not existing_active and today.weekday() < 5:
        subject = subjects["CS301"]
        now_time = datetime.now().strftime("%H:%M")
        start = "10:00" if now_time < "10:00" else now_time
        end_minutes = (datetime.now() + timedelta(minutes=45)).strftime("%H:%M")
        try:
            dup = col("lecture_sessions").find_one(
                {
                    "classId": classes["CSE-3A"]["_id"],
                    "subjectId": subject["_id"],
                    "date": today.isoformat(),
                    "status": {"$in": ["active", "completed"]},
                }
            )
            if not dup:
                roster = class_students["CSE-3A"]
                session_id = col("lecture_sessions").insert_one(
                    {
                        "classId": classes["CSE-3A"]["_id"],
                        "subjectId": subject["_id"],
                        "teacherId": subject["teacherId"],
                        "date": today.isoformat(),
                        "startTime": start,
                        "endTime": end_minutes if end_minutes > start else "23:59",
                        "topic": "Live demo - face recognition",
                        "room": subject.get("room"),
                        "status": "active",
                        "totalStudents": len(roster),
                        "presentCount": 0,
                        "absentCount": len(roster),
                        "attendancePercentage": 0.0,
                        "createdBy": admin["_id"],
                        "createdAt": utcnow(),
                        "updatedAt": utcnow(),
                        "completedAt": None,
                    }
                ).inserted_id
                col("attendance_records").insert_many(
                    [
                        {
                            "sessionId": session_id,
                            "studentRecordId": student["_id"],
                            "rollNo": student["studentId"],
                            "studentName": student["studentName"],
                            "classId": classes["CSE-3A"]["_id"],
                            "subjectId": subject["_id"],
                            "teacherId": subject["teacherId"],
                            "date": today.isoformat(),
                            "startTime": start,
                            "status": "absent",
                            "method": None,
                            "faceDistance": None,
                            "markedAt": None,
                            "markedBy": None,
                            "note": None,
                            "createdAt": utcnow(),
                            "updatedAt": utcnow(),
                        }
                        for student in roster
                    ]
                )
                print("Created one live demo session (Data Structures).")
        except Exception as exc:
            print(f"Live demo session skipped: {exc}")

    col("settings").update_one(
        {"key": "institution_name"},
        {
            "$set": {
                "key": "institution_name",
                "value": "Campus Institute of Technology",
                "updatedAt": now,
                "updatedBy": admin["_id"],
            }
        },
        upsert=True,
    )
    col("settings").update_one(
        {"key": "attendance_threshold"},
        {
            "$set": {
                "key": "attendance_threshold",
                "value": 75.0,
                "updatedAt": now,
                "updatedBy": admin["_id"],
            }
        },
        upsert=True,
    )
    col("settings").update_one(
        {"key": "demo_seeded"},
        {"$set": {"key": "demo_seeded", "value": True, "updatedAt": now}},
        upsert=True,
    )
    record_audit(
        admin,
        "seed.demo",
        "system",
        None,
        meta={
            "classes": len(classes),
            "students": col("students").count_documents({}),
            "sessions": col("lecture_sessions").count_documents({}),
        },
    )

    print("")
    print("Demo data ready.")
    print("Admin   : admin@campus.edu / Admin@12345")
    print("Teacher : anita@campus.edu / Teacher@12345")
    print("Student : student@campus.edu / Student@12345")
    print("All other demo students use Student@12345")
    return 0


def cmd_reset_password(args):
    create_app()
    email = args.email.strip().lower()
    user = col("users").find_one({"email": email})
    if not user:
        print(f"No account found for {email}")
        return 1
    password = _password_from_arg(args.password)
    col("users").update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "passwordHash": hash_password(password),
                "passwordChangedAt": utcnow(),
                "updatedAt": utcnow(),
            }
        },
    )
    col("auth_sessions").delete_many({"userId": user["_id"]})
    print(f"Password reset for {email}")
    print(f"New password: {password}")
    return 0


def main():
    parser = argparse.ArgumentParser(description="Attendance system maintenance")
    sub = parser.add_subparsers(dest="command", required=True)

    init_parser = sub.add_parser("init-db")
    init_parser.set_defaults(func=cmd_init_db)

    admin_parser = sub.add_parser("create-admin")
    admin_parser.add_argument("--name")
    admin_parser.add_argument("--email", required=True)
    admin_parser.add_argument("--password")
    admin_parser.set_defaults(func=cmd_create_admin)

    seed_parser = sub.add_parser("seed-demo")
    seed_parser.add_argument("--reset", action="store_true")
    seed_parser.add_argument("--no-faces", action="store_true")
    seed_parser.set_defaults(func=cmd_seed_demo)

    warm_parser = sub.add_parser("warmup-face")
    warm_parser.set_defaults(func=cmd_warmup)

    reset_parser = sub.add_parser("reset-password")
    reset_parser.add_argument("--email", required=True)
    reset_parser.add_argument("--password")
    reset_parser.set_defaults(func=cmd_reset_password)

    args = parser.parse_args()
    return args.func(args) or 0


if __name__ == "__main__":
    raise SystemExit(main())
