"""Administrator API."""
from __future__ import annotations

import csv
import io
import re
import secrets
from datetime import date

from bson import ObjectId
from flask import Blueprint, Response, jsonify, request
from pymongo.errors import DuplicateKeyError

from core.attendance import class_report, global_overview, student_summary
from core.audit import record_audit
from core.db import col, get_threshold, to_object_id, utcnow
from core.face import FaceServiceError, extract_embeddings_from_images
from core.lookups import enrich_sessions, enrich_students, enrich_subjects
from core.security import (
    auth_required,
    current_user,
    hash_password,
    password_errors,
    revoke_user_sessions,
    verify_password,
)
from core.sessions import (
    SessionError,
    cancel_session,
    complete_session,
    create_lecture_session,
    delete_session,
)
from core.utils import (
    clean_str,
    doc_out,
    docs_out,
    error,
    json_body,
    pagination,
    parse_date,
    require_fields,
    valid_email,
)

bp = Blueprint("admin", __name__, url_prefix="/api/admin")

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
ROLES = {"admin", "teacher", "student"}


def _generate_password() -> str:
    return f"Tmp{secrets.token_hex(5)}9"


def _email_in_use(email: str, exclude_user=None, exclude_student=None) -> bool:
    user_query = {"email": email}
    student_query = {"email": email}
    if exclude_user:
        user_query["_id"] = {"$ne": exclude_user}
    if exclude_student:
        student_query["_id"] = {"$ne": exclude_student}
    return bool(col("users").find_one(user_query) or col("students").find_one(student_query))


def _class_or_error(class_id):
    oid = to_object_id(class_id)
    if not oid:
        return None, error("A valid class is required")
    klass = col("classes").find_one({"_id": oid})
    if not klass:
        return None, error("Class not found", 404)
    return klass, None


def _create_student_account(student: dict, password: str, actor: dict, generated: bool):
    now = utcnow()
    user_doc = {
        "name": student["studentName"],
        "email": student["email"],
        "passwordHash": hash_password(password),
        "role": "student",
        "status": "active",
        "studentRecordId": student["_id"],
        "employeeId": None,
        "department": student.get("department"),
        "createdBy": actor["_id"],
        "createdAt": now,
        "updatedAt": now,
        "lastLoginAt": None,
        "mustChangePassword": generated,
    }
    try:
        result = col("users").insert_one(user_doc)
    except DuplicateKeyError as exc:
        raise ValueError("An account with this email already exists") from exc
    user_doc["_id"] = result.inserted_id
    return user_doc


@bp.get("/dashboard")
@auth_required(["admin"])
def dashboard():
    db = col("classes").database
    overview = global_overview(db)
    overview["recentSessions"] = enrich_sessions(db, overview["recentSessions"])
    class_performance = []
    total_shortage = 0
    for klass in col("classes").find({"status": {"$ne": "inactive"}}).sort("name", 1):
        report = class_report(db, klass["_id"])
        total_shortage += report["shortageCount"]
        class_performance.append(
            {
                "id": str(klass["_id"]),
                "name": klass.get("name"),
                "code": klass.get("code"),
                "studentCount": report["studentCount"],
                "conducted": report["conducted"],
                "averagePercentage": report["averagePercentage"],
                "shortageCount": report["shortageCount"],
            }
        )

    today = date.today().isoformat()
    sessions = enrich_sessions(
        db, col("lecture_sessions").find({"date": today}).sort("startTime", 1)
    )
    audit = docs_out(
        col("audit_logs").find().sort("timestamp", -1).limit(8)
    )
    return jsonify(
        {
            "success": True,
            "overview": overview,
            "shortageCount": total_shortage,
            "classPerformance": class_performance,
            "todaySessions": sessions,
            "recentAudit": audit,
        }
    )


# ---------------------------------------------------------------------------
# Students
# ---------------------------------------------------------------------------


@bp.get("/students")
@auth_required(["admin"])
def list_students():
    page, limit = pagination()
    query: dict = {}
    class_id = request.args.get("classId")
    if class_id:
        oid = to_object_id(class_id)
        if oid:
            query["classId"] = oid
    status = request.args.get("status")
    if status in ("active", "inactive"):
        query["status"] = status
    q = clean_str(request.args.get("q"), 100)
    if q:
        regex = re.compile(re.escape(q), re.IGNORECASE)
        query["$or"] = [
            {"studentName": regex},
            {"studentId": regex},
            {"email": regex},
            {"phone": regex},
        ]
    total = col("students").count_documents(query)
    students = list(
        col("students")
        .find(query)
        .sort("studentId", 1)
        .skip((page - 1) * limit)
        .limit(limit)
    )
    classes = list(col("classes").find().sort("name", 1))
    return jsonify(
        {
            "success": True,
            "items": enrich_students(col("students").database, students),
            "total": total,
            "page": page,
            "limit": limit,
            "pages": max(1, (total + limit - 1) // limit),
            "classes": docs_out(classes),
        }
    )


@bp.post("/students")
@auth_required(["admin"])
def create_student():
    data = json_body()
    actor = current_user()
    required = require_fields(
        data, ["studentId", "studentName", "email", "classId"]
    )
    if required:
        return error(required)
    student_id = clean_str(data.get("studentId"), 40)
    name = clean_str(data.get("studentName"), 120)
    email = clean_str(data.get("email"), 160).lower()
    if not valid_email(email):
        return error("Please provide a valid email address")
    klass, klass_error = _class_or_error(data.get("classId"))
    if klass_error:
        return klass_error

    password = str(data.get("password") or "").strip()
    generated = False
    temp_password = None
    if password:
        message = password_errors(password)
        if message:
            return error(message)
    else:
        password = _generate_password()
        generated = True
        temp_password = password

    if _email_in_use(email):
        return error("This email is already registered", 409)
    if col("students").find_one({"studentId": student_id}):
        return error("A student with this roll number already exists", 409)

    now = utcnow()
    student = {
        "studentId": student_id,
        "studentName": name,
        "email": email,
        "phone": clean_str(data.get("phone"), 30) or None,
        "gender": clean_str(data.get("gender"), 30) or None,
        "dob": clean_str(data.get("dob"), 30) or None,
        "department": clean_str(data.get("department"), 120)
        or klass.get("department"),
        "semester": clean_str(data.get("semester"), 20)
        or str(klass.get("semester") or ""),
        "section": clean_str(data.get("section"), 20) or klass.get("section"),
        "classId": klass["_id"],
        "guardianName": clean_str(data.get("guardianName"), 120) or None,
        "guardianPhone": clean_str(data.get("guardianPhone"), 30) or None,
        "address": clean_str(data.get("address"), 300) or None,
        "admissionYear": clean_str(data.get("admissionYear"), 10)
        or klass.get("academicYear"),
        "status": "active",
        "embeddings": [],
        "faceRegisteredAt": None,
        "faceImageCount": 0,
        "createdBy": actor["_id"],
        "createdAt": now,
        "updatedAt": now,
    }
    try:
        result = col("students").insert_one(student)
    except DuplicateKeyError:
        return error("A student with this roll number already exists", 409)
    student["_id"] = result.inserted_id
    try:
        _create_student_account(student, password, actor, generated)
    except ValueError as exc:
        col("students").delete_one({"_id": result.inserted_id})
        return error(str(exc), 409)

    record_audit(actor, "student.create", "student", result.inserted_id, after=student)
    response = {
        "success": True,
        "student": doc_out(student),
        "message": "Student created successfully",
    }
    if temp_password:
        response["temporaryPassword"] = temp_password
        response["message"] += ". Share the temporary password with the student."
    return jsonify(response), 201


@bp.get("/students/<student_id>")
@auth_required(["admin"])
def get_student(student_id):
    oid = to_object_id(student_id)
    student = col("students").find_one({"_id": oid}) if oid else None
    if not student:
        return error("Student not found", 404)
    account = col("users").find_one({"studentRecordId": student["_id"]})
    summary = student_summary(col("students").database, student)
    data = enrich_students(col("students").database, [student])[0]
    return jsonify(
        {
            "success": True,
            "student": data,
            "account": doc_out(account),
            "attendance": summary,
        }
    )


@bp.put("/students/<student_id>")
@auth_required(["admin"])
def update_student(student_id):
    oid = to_object_id(student_id)
    student = col("students").find_one({"_id": oid}) if oid else None
    if not student:
        return error("Student not found", 404)
    data = json_body()
    actor = current_user()
    before = dict(student)

    student_id_value = clean_str(data.get("studentId"), 40) or student["studentId"]
    name = clean_str(data.get("studentName"), 120) or student["studentName"]
    email = (clean_str(data.get("email"), 160) or student["email"]).lower()
    if not valid_email(email):
        return error("Please provide a valid email address")
    record_count = col("attendance_records").count_documents(
        {"studentRecordId": student["_id"]}
    )

    if student_id_value != student["studentId"]:
        if record_count:
            return error("The roll number cannot be changed after attendance has been recorded")
        if col("students").find_one(
            {"studentId": student_id_value, "_id": {"$ne": student["_id"]}}
        ):
            return error("A student with this roll number already exists", 409)

    class_id = to_object_id(data.get("classId")) or student.get("classId")
    if class_id != student.get("classId"):
        if record_count:
            return error(
                "The class cannot be changed after attendance has been recorded. "
                "Deactivate this record and create a new one if a transfer is required."
            )
        klass, klass_error = _class_or_error(class_id)
        if klass_error:
            return klass_error
    else:
        klass = col("classes").find_one({"_id": class_id}) or {}

    if email != student["email"] and _email_in_use(
        email, exclude_user=(col("users").find_one({"studentRecordId": student["_id"]}) or {}).get("_id"), exclude_student=student["_id"]
    ):
        return error("This email is already registered", 409)

    status = data.get("status", student.get("status", "active"))
    if status not in ("active", "inactive"):
        return error("Status must be active or inactive")

    update = {
        "studentId": student_id_value,
        "studentName": name,
        "email": email,
        "phone": clean_str(data.get("phone"), 30) or None,
        "gender": clean_str(data.get("gender"), 30) or None,
        "dob": clean_str(data.get("dob"), 30) or None,
        "department": clean_str(data.get("department"), 120) or klass.get("department"),
        "semester": clean_str(data.get("semester"), 20) or str(klass.get("semester") or ""),
        "section": clean_str(data.get("section"), 20) or klass.get("section"),
        "classId": class_id,
        "guardianName": clean_str(data.get("guardianName"), 120) or None,
        "guardianPhone": clean_str(data.get("guardianPhone"), 30) or None,
        "address": clean_str(data.get("address"), 300) or None,
        "admissionYear": clean_str(data.get("admissionYear"), 10) or klass.get("academicYear"),
        "status": status,
        "updatedAt": utcnow(),
    }
    col("students").update_one({"_id": student["_id"]}, {"$set": update})
    account = col("users").find_one({"studentRecordId": student["_id"]})
    if account:
        col("users").update_one(
            {"_id": account["_id"]},
            {
                "$set": {
                    "name": name,
                    "email": email,
                    "department": update["department"],
                    "status": "active" if status == "active" else "inactive",
                    "updatedAt": utcnow(),
                }
            },
        )
        if status == "inactive":
            revoke_user_sessions(account["_id"])

    updated = col("students").find_one({"_id": student["_id"]})
    record_audit(actor, "student.update", "student", student["_id"], before=before, after=updated)
    return jsonify(
        {
            "success": True,
            "student": enrich_students(col("students").database, [updated])[0],
            "message": "Student updated successfully",
        }
    )


@bp.delete("/students/<student_id>")
@auth_required(["admin"])
def deactivate_student(student_id):
    oid = to_object_id(student_id)
    student = col("students").find_one({"_id": oid}) if oid else None
    if not student:
        return error("Student not found", 404)
    actor = current_user()
    now = utcnow()
    col("students").update_one(
        {"_id": student["_id"]}, {"$set": {"status": "inactive", "updatedAt": now}}
    )
    account = col("users").find_one({"studentRecordId": student["_id"]})
    if account:
        col("users").update_one(
            {"_id": account["_id"]},
            {"$set": {"status": "inactive", "updatedAt": now}},
        )
        revoke_user_sessions(account["_id"])
    updated = col("students").find_one({"_id": student["_id"]})
    record_audit(actor, "student.deactivate", "student", student["_id"], before=student, after=updated)
    return jsonify(
        {
            "success": True,
            "message": "Student deactivated. Attendance history has been preserved.",
        }
    )


@bp.post("/students/<student_id>/account")
@auth_required(["admin"])
def student_account(student_id):
    oid = to_object_id(student_id)
    student = col("students").find_one({"_id": oid}) if oid else None
    if not student:
        return error("Student not found", 404)
    if student.get("status") != "active":
        return error("Reactivate the student before creating a portal account")
    actor = current_user()
    data = json_body()
    password = str(data.get("password") or "").strip()
    generated = False
    temp_password = None
    if password:
        message = password_errors(password)
        if message:
            return error(message)
    else:
        password = _generate_password()
        generated = True
        temp_password = password

    account = col("users").find_one({"studentRecordId": student["_id"]})
    if account:
        col("users").update_one(
            {"_id": account["_id"]},
            {
                "$set": {
                    "passwordHash": hash_password(password),
                    "status": "active",
                    "mustChangePassword": generated,
                    "passwordChangedAt": utcnow(),
                    "updatedAt": utcnow(),
                }
            },
        )
        revoke_user_sessions(account["_id"])
        record_audit(actor, "student.account_reset", "user", account["_id"])
    else:
        if _email_in_use(student["email"]):
            return error("The student's email is already used by another account", 409)
        try:
            account = _create_student_account(student, password, actor, generated)
        except ValueError as exc:
            return error(str(exc), 409)
        record_audit(actor, "student.account_create", "user", account["_id"])

    response = {
        "success": True,
        "account": doc_out(account),
        "message": "Student account is ready",
    }
    if temp_password:
        response["temporaryPassword"] = temp_password
    return jsonify(response)


@bp.post("/students/<student_id>/face")
@auth_required(["admin"])
def register_face(student_id):
    oid = to_object_id(student_id)
    student = col("students").find_one({"_id": oid}) if oid else None
    if not student:
        return error("Student not found", 404)
    data = json_body()
    images = data.get("images")
    if not isinstance(images, list) or len(images) < 3:
        return error("At least three face images are required")
    images = [img for img in images if isinstance(img, str)][:5]
    actor = current_user()
    try:
        embeddings, errors = extract_embeddings_from_images(images)
    except FaceServiceError as exc:
        return error(str(exc), exc.status)
    if len(embeddings) < 3:
        return (
            jsonify(
                {
                    "success": False,
                    "error": "Could not register the face. Please retake the photos in good lighting.",
                    "details": errors,
                }
            ),
            400,
        )
    now = utcnow()
    col("students").update_one(
        {"_id": student["_id"]},
        {
            "$set": {
                "embeddings": embeddings,
                "faceRegisteredAt": now,
                "faceImageCount": len(embeddings),
                "updatedAt": now,
            }
        },
    )
    record_audit(
        actor,
        "student.face_register",
        "student",
        student["_id"],
        meta={"images": len(embeddings)},
    )
    return jsonify(
        {
            "success": True,
            "message": f"Face registered from {len(embeddings)} images",
            "faceImageCount": len(embeddings),
        }
    )


# ---------------------------------------------------------------------------
# Users (admins and teachers)
# ---------------------------------------------------------------------------


@bp.get("/users")
@auth_required(["admin"])
def list_users():
    page, limit = pagination()
    query: dict = {}
    role = request.args.get("role")
    if role in ROLES:
        query["role"] = role
    status = request.args.get("status")
    if status in ("active", "inactive"):
        query["status"] = status
    q = clean_str(request.args.get("q"), 100)
    if q:
        regex = re.compile(re.escape(q), re.IGNORECASE)
        query["$or"] = [
            {"name": regex},
            {"email": regex},
            {"employeeId": regex},
            {"department": regex},
        ]
    total = col("users").count_documents(query)
    users = list(
        col("users")
        .find(query)
        .sort([("role", 1), ("name", 1)])
        .skip((page - 1) * limit)
        .limit(limit)
    )
    return jsonify(
        {
            "success": True,
            "items": docs_out(users),
            "total": total,
            "page": page,
            "limit": limit,
            "pages": max(1, (total + limit - 1) // limit),
        }
    )


@bp.post("/users")
@auth_required(["admin"])
def create_user():
    data = json_body()
    actor = current_user()
    role = clean_str(data.get("role"), 20)
    if role not in ("admin", "teacher"):
        return error("Role must be admin or teacher. Create students from the Students page.")
    required = require_fields(data, ["name", "email", "password"])
    if required:
        return error(required)
    name = clean_str(data.get("name"), 120)
    email = clean_str(data.get("email"), 160).lower()
    if not valid_email(email):
        return error("Please provide a valid email address")
    message = password_errors(str(data.get("password") or ""))
    if message:
        return error(message)
    if _email_in_use(email):
        return error("This email is already registered", 409)
    now = utcnow()
    doc = {
        "name": name,
        "email": email,
        "passwordHash": hash_password(str(data["password"])),
        "role": role,
        "status": "active",
        "studentRecordId": None,
        "employeeId": clean_str(data.get("employeeId"), 40) or None,
        "department": clean_str(data.get("department"), 120) or None,
        "createdBy": actor["_id"],
        "createdAt": now,
        "updatedAt": now,
        "lastLoginAt": None,
        "mustChangePassword": True,
    }
    try:
        result = col("users").insert_one(doc)
    except DuplicateKeyError:
        return error("This email is already registered", 409)
    doc["_id"] = result.inserted_id
    record_audit(actor, "user.create", "user", result.inserted_id, after=doc)
    return jsonify({"success": True, "user": doc_out(doc)}), 201


@bp.put("/users/<user_id>")
@auth_required(["admin"])
def update_user(user_id):
    oid = to_object_id(user_id)
    target = col("users").find_one({"_id": oid}) if oid else None
    if not target:
        return error("User not found", 404)
    if target.get("role") == "student":
        return error("Student accounts are managed from the Students page")
    data = json_body()
    actor = current_user()
    before = dict(target)
    name = clean_str(data.get("name"), 120) or target.get("name")
    email = (clean_str(data.get("email"), 160) or target.get("email")).lower()
    if not valid_email(email):
        return error("Please provide a valid email address")
    if email != target.get("email") and _email_in_use(email, exclude_user=target["_id"]):
        return error("This email is already registered", 409)
    status = data.get("status", target.get("status", "active"))
    if status not in ("active", "inactive"):
        return error("Status must be active or inactive")
    if target["_id"] == actor["_id"] and status == "inactive":
        return error("You cannot deactivate your own account")
    if target.get("role") == "admin" and status == "inactive":
        active_admins = col("users").count_documents(
            {"role": "admin", "status": "active", "_id": {"$ne": target["_id"]}}
        )
        if active_admins == 0:
            return error("The last active administrator cannot be deactivated")

    update = {
        "name": name,
        "email": email,
        "employeeId": clean_str(data.get("employeeId"), 40) or None,
        "department": clean_str(data.get("department"), 120) or None,
        "status": status,
        "updatedAt": utcnow(),
    }
    col("users").update_one({"_id": target["_id"]}, {"$set": update})
    if status == "inactive":
        revoke_user_sessions(target["_id"])
    updated = col("users").find_one({"_id": target["_id"]})
    record_audit(actor, "user.update", "user", target["_id"], before=before, after=updated)
    return jsonify({"success": True, "user": doc_out(updated)})


@bp.delete("/users/<user_id>")
@auth_required(["admin"])
def deactivate_user(user_id):
    oid = to_object_id(user_id)
    target = col("users").find_one({"_id": oid}) if oid else None
    if not target:
        return error("User not found", 404)
    if target.get("role") == "student":
        return error("Student accounts are managed from the Students page")
    actor = current_user()
    if target["_id"] == actor["_id"]:
        return error("You cannot deactivate your own account")
    if target.get("role") == "admin":
        active_admins = col("users").count_documents(
            {"role": "admin", "status": "active", "_id": {"$ne": target["_id"]}}
        )
        if active_admins == 0:
            return error("The last active administrator cannot be deactivated")
    now = utcnow()
    col("users").update_one(
        {"_id": target["_id"]}, {"$set": {"status": "inactive", "updatedAt": now}}
    )
    revoke_user_sessions(target["_id"])
    updated = col("users").find_one({"_id": target["_id"]})
    record_audit(actor, "user.deactivate", "user", target["_id"], before=target, after=updated)
    return jsonify({"success": True, "message": "User deactivated"})


@bp.post("/users/<user_id>/reset-password")
@auth_required(["admin"])
def reset_user_password(user_id):
    oid = to_object_id(user_id)
    target = col("users").find_one({"_id": oid}) if oid else None
    if not target:
        return error("User not found", 404)
    actor = current_user()
    data = json_body()
    password = str(data.get("newPassword") or data.get("password") or "").strip()
    generated = False
    if password:
        message = password_errors(password)
        if message:
            return error(message)
    else:
        password = _generate_password()
        generated = True
    col("users").update_one(
        {"_id": target["_id"]},
        {
            "$set": {
                "passwordHash": hash_password(password),
                "passwordChangedAt": utcnow(),
                "mustChangePassword": True,
                "updatedAt": utcnow(),
            }
        },
    )
    revoke_user_sessions(target["_id"])
    record_audit(actor, "user.password_reset", "user", target["_id"])
    response = {"success": True, "message": "Password reset successfully"}
    if generated:
        response["temporaryPassword"] = password
    return jsonify(response)


# ---------------------------------------------------------------------------
# Classes
# ---------------------------------------------------------------------------


@bp.get("/classes")
@auth_required(["admin"])
def list_classes():
    classes = list(col("classes").find().sort("name", 1))
    items = []
    for klass in classes:
        item = doc_out(klass)
        item["studentCount"] = col("students").count_documents(
            {"classId": klass["_id"], "status": "active"}
        )
        item["subjectCount"] = col("subjects").count_documents(
            {"classId": klass["_id"], "status": "active"}
        )
        items.append(item)
    return jsonify({"success": True, "items": items})


@bp.post("/classes")
@auth_required(["admin"])
def create_class():
    data = json_body()
    actor = current_user()
    required = require_fields(data, ["code", "name"])
    if required:
        return error(required)
    code = clean_str(data.get("code"), 20).upper()
    name = clean_str(data.get("name"), 120)
    if col("classes").find_one({"code": code}):
        return error("A class with this code already exists", 409)
    try:
        semester = int(data.get("semester") or 1)
    except (TypeError, ValueError):
        return error("Semester must be a number")
    now = utcnow()
    doc = {
        "code": code,
        "name": name,
        "department": clean_str(data.get("department"), 120) or None,
        "semester": semester,
        "section": clean_str(data.get("section"), 20) or None,
        "academicYear": clean_str(data.get("academicYear"), 20) or None,
        "status": "active",
        "createdBy": actor["_id"],
        "createdAt": now,
        "updatedAt": now,
    }
    try:
        result = col("classes").insert_one(doc)
    except DuplicateKeyError:
        return error("A class with this code already exists", 409)
    doc["_id"] = result.inserted_id
    record_audit(actor, "class.create", "class", result.inserted_id, after=doc)
    return jsonify({"success": True, "class": doc_out(doc)}), 201


@bp.put("/classes/<class_id>")
@auth_required(["admin"])
def update_class(class_id):
    oid = to_object_id(class_id)
    klass = col("classes").find_one({"_id": oid}) if oid else None
    if not klass:
        return error("Class not found", 404)
    data = json_body()
    actor = current_user()
    before = dict(klass)
    code = clean_str(data.get("code"), 20).upper() or klass["code"]
    name = clean_str(data.get("name"), 120) or klass["name"]
    if code != klass["code"] and col("classes").find_one(
        {"code": code, "_id": {"$ne": klass["_id"]}}
    ):
        return error("A class with this code already exists", 409)
    status = data.get("status", klass.get("status", "active"))
    if status not in ("active", "inactive"):
        return error("Status must be active or inactive")
    try:
        semester = int(data.get("semester", klass.get("semester") or 1))
    except (TypeError, ValueError):
        return error("Semester must be a number")
    update = {
        "code": code,
        "name": name,
        "department": clean_str(data.get("department"), 120) or None,
        "semester": semester,
        "section": clean_str(data.get("section"), 20) or None,
        "academicYear": clean_str(data.get("academicYear"), 20) or None,
        "status": status,
        "updatedAt": utcnow(),
    }
    col("classes").update_one({"_id": klass["_id"]}, {"$set": update})
    updated = col("classes").find_one({"_id": klass["_id"]})
    record_audit(actor, "class.update", "class", klass["_id"], before=before, after=updated)
    return jsonify({"success": True, "class": doc_out(updated)})


@bp.delete("/classes/<class_id>")
@auth_required(["admin"])
def delete_class(class_id):
    oid = to_object_id(class_id)
    klass = col("classes").find_one({"_id": oid}) if oid else None
    if not klass:
        return error("Class not found", 404)
    if col("students").count_documents({"classId": klass["_id"]}):
        return error("This class has students and cannot be deleted. Deactivate it instead.")
    if col("subjects").count_documents({"classId": klass["_id"]}):
        return error("This class has subjects and cannot be deleted")
    col("classes").delete_one({"_id": klass["_id"]})
    record_audit(current_user(), "class.delete", "class", klass["_id"], before=klass)
    return jsonify({"success": True, "message": "Class deleted"})


# ---------------------------------------------------------------------------
# Subjects
# ---------------------------------------------------------------------------


@bp.get("/subjects")
@auth_required(["admin"])
def list_subjects():
    query: dict = {}
    class_id = to_object_id(request.args.get("classId"))
    if class_id:
        query["classId"] = class_id
    teacher_id = to_object_id(request.args.get("teacherId"))
    if teacher_id:
        query["teacherId"] = teacher_id
    status = request.args.get("status")
    if status in ("active", "inactive"):
        query["status"] = status
    q = clean_str(request.args.get("q"), 100)
    if q:
        regex = re.compile(re.escape(q), re.IGNORECASE)
        query["$or"] = [{"name": regex}, {"code": regex}]
    subjects = list(col("subjects").find(query).sort("code", 1))
    items = enrich_subjects(col("subjects").database, subjects)
    for item in items:
        subject_oid = to_object_id(item["id"])
        item["sessionCount"] = col("lecture_sessions").count_documents(
            {"subjectId": subject_oid, "status": "completed"}
        )
    return jsonify({"success": True, "items": items})


def _subject_validation(data, klass, existing=None):
    code = clean_str(data.get("code"), 20).upper()
    name = clean_str(data.get("name"), 120)
    if not code or not name:
        return None, "Subject code and name are required"
    duplicate_query = {"code": code}
    if existing:
        duplicate_query["_id"] = {"$ne": existing["_id"]}
    if col("subjects").find_one(duplicate_query):
        return None, "A subject with this code already exists"
    teacher_id = to_object_id(data.get("teacherId"))
    if not teacher_id:
        return None, "Please assign a teacher to the subject"
    teacher = col("users").find_one(
        {"_id": teacher_id, "role": "teacher", "status": "active"}
    )
    if not teacher:
        return None, "The selected teacher is not active"
    try:
        semester = int(data.get("semester") or klass.get("semester") or 1)
    except (TypeError, ValueError):
        return None, "Semester must be a number"
    return {
        "code": code,
        "name": name,
        "classId": klass["_id"],
        "teacherId": teacher_id,
        "semester": semester,
        "credits": clean_str(data.get("credits"), 10) or None,
        "room": clean_str(data.get("room"), 40) or None,
        "description": clean_str(data.get("description"), 300) or None,
    }, None


@bp.post("/subjects")
@auth_required(["admin"])
def create_subject():
    data = json_body()
    actor = current_user()
    klass, klass_error = _class_or_error(data.get("classId"))
    if klass_error:
        return klass_error
    fields, message = _subject_validation(data, klass)
    if message:
        return error(message, 409 if "already exists" in message else 400)
    now = utcnow()
    doc = {
        **fields,
        "status": "active",
        "createdBy": actor["_id"],
        "createdAt": now,
        "updatedAt": now,
    }
    try:
        result = col("subjects").insert_one(doc)
    except DuplicateKeyError:
        return error("A subject with this code already exists", 409)
    doc["_id"] = result.inserted_id
    record_audit(actor, "subject.create", "subject", result.inserted_id, after=doc)
    return jsonify(
        {
            "success": True,
            "subject": enrich_subjects(col("subjects").database, [doc])[0],
        }
    ), 201


@bp.put("/subjects/<subject_id>")
@auth_required(["admin"])
def update_subject(subject_id):
    oid = to_object_id(subject_id)
    subject = col("subjects").find_one({"_id": oid}) if oid else None
    if not subject:
        return error("Subject not found", 404)
    data = json_body()
    actor = current_user()
    before = dict(subject)
    class_id = to_object_id(data.get("classId")) or subject["classId"]
    klass, klass_error = _class_or_error(class_id)
    if klass_error:
        return klass_error
    if class_id != subject["classId"] and col("lecture_sessions").count_documents(
        {"subjectId": subject["_id"]}
    ):
        return error("The class cannot be changed after sessions have been held")
    merged = {
        "code": data.get("code", subject.get("code")),
        "name": data.get("name", subject.get("name")),
        "teacherId": data.get("teacherId", subject.get("teacherId")),
        "semester": data.get("semester", subject.get("semester")),
        "credits": data.get("credits", subject.get("credits")),
        "room": data.get("room", subject.get("room")),
        "description": data.get("description", subject.get("description")),
    }
    fields, message = _subject_validation(merged, klass, existing=subject)
    if message:
        return error(message, 409 if "already exists" in message else 400)
    status = data.get("status", subject.get("status", "active"))
    if status not in ("active", "inactive"):
        return error("Status must be active or inactive")
    update = {**fields, "status": status, "updatedAt": utcnow()}
    col("subjects").update_one({"_id": subject["_id"]}, {"$set": update})
    updated = col("subjects").find_one({"_id": subject["_id"]})
    record_audit(actor, "subject.update", "subject", subject["_id"], before=before, after=updated)
    return jsonify(
        {
            "success": True,
            "subject": enrich_subjects(col("subjects").database, [updated])[0],
        }
    )


@bp.delete("/subjects/<subject_id>")
@auth_required(["admin"])
def delete_subject(subject_id):
    oid = to_object_id(subject_id)
    subject = col("subjects").find_one({"_id": oid}) if oid else None
    if not subject:
        return error("Subject not found", 404)
    if col("lecture_sessions").count_documents({"subjectId": subject["_id"]}):
        return error("This subject has lecture history and cannot be deleted. Deactivate it instead.")
    if col("timetable").count_documents({"subjectId": subject["_id"]}):
        return error("Remove the timetable entries for this subject first")
    col("subjects").delete_one({"_id": subject["_id"]})
    record_audit(current_user(), "subject.delete", "subject", subject["_id"], before=subject)
    return jsonify({"success": True, "message": "Subject deleted"})


# ---------------------------------------------------------------------------
# Timetable
# ---------------------------------------------------------------------------


def _enrich_timetable(db, entries) -> list[dict]:
    entries = list(entries)
    class_ids = [e.get("classId") for e in entries]
    subject_ids = [e.get("subjectId") for e in entries]
    teacher_ids = [e.get("teacherId") for e in entries]
    classes = {c["_id"]: c for c in db.classes.find({"_id": {"$in": class_ids}})}
    subjects = {s["_id"]: s for s in db.subjects.find({"_id": {"$in": subject_ids}})}
    teachers = {u["_id"]: u for u in db.users.find({"_id": {"$in": teacher_ids}})}
    out = []
    for entry in entries:
        item = doc_out(entry)
        klass = classes.get(entry.get("classId"))
        subject = subjects.get(entry.get("subjectId"))
        teacher = teachers.get(entry.get("teacherId"))
        item["className"] = klass.get("name") if klass else None
        item["classCode"] = klass.get("code") if klass else None
        item["subjectName"] = subject.get("name") if subject else None
        item["subjectCode"] = subject.get("code") if subject else None
        item["teacherName"] = teacher.get("name") if teacher else None
        out.append(item)
    return out


def _timetable_validation(data, existing=None):
    klass, klass_error = _class_or_error(data.get("classId"))
    if klass_error:
        return None, "Invalid class"
    subject_oid = to_object_id(data.get("subjectId"))
    subject = col("subjects").find_one({"_id": subject_oid}) if subject_oid else None
    if not subject:
        return None, "A valid subject is required"
    if subject.get("classId") != klass["_id"]:
        return None, "The subject does not belong to the selected class"
    if subject.get("status", "active") != "active":
        return None, "The selected subject is inactive"
    day = clean_str(data.get("day"), 20)
    if day not in DAYS:
        return None, "Please select a valid day"
    start = clean_str(data.get("startTime"), 10)
    end = clean_str(data.get("endTime"), 10)
    from core.sessions import validate_time

    try:
        start = validate_time(start, "Start time")
        end = validate_time(end, "End time")
    except SessionError as exc:
        return None, str(exc)
    if end <= start:
        return None, "End time must be after start time"
    teacher_id = subject.get("teacherId")
    conflict_query = {
        "day": day,
        "$or": [{"classId": klass["_id"]}, {"teacherId": teacher_id}],
        "startTime": {"$lt": end},
        "endTime": {"$gt": start},
    }
    if existing:
        conflict_query["_id"] = {"$ne": existing["_id"]}
    if col("timetable").find_one(conflict_query):
        return None, "This slot conflicts with an existing class or teacher schedule"
    return {
        "classId": klass["_id"],
        "subjectId": subject["_id"],
        "teacherId": teacher_id,
        "day": day,
        "startTime": start,
        "endTime": end,
        "room": clean_str(data.get("room"), 40) or subject.get("room"),
    }, None


@bp.get("/timetable")
@auth_required(["admin"])
def list_timetable():
    query: dict = {}
    class_id = to_object_id(request.args.get("classId"))
    if class_id:
        query["classId"] = class_id
    teacher_id = to_object_id(request.args.get("teacherId"))
    if teacher_id:
        query["teacherId"] = teacher_id
    day = request.args.get("day")
    if day in DAYS:
        query["day"] = day
    entries = col("timetable").find(query)
    items = _enrich_timetable(col("timetable").database, entries)
    items.sort(key=lambda x: (DAYS.index(x["day"]) if x.get("day") in DAYS else 99, x.get("startTime") or ""))
    return jsonify({"success": True, "items": items, "days": DAYS})


@bp.post("/timetable")
@auth_required(["admin"])
def create_timetable():
    data = json_body()
    fields, message = _timetable_validation(data)
    if message:
        return error(message, 409 if "conflicts" in message else 400)
    actor = current_user()
    now = utcnow()
    doc = {
        **fields,
        "createdBy": actor["_id"],
        "createdAt": now,
        "updatedAt": now,
    }
    result = col("timetable").insert_one(doc)
    doc["_id"] = result.inserted_id
    record_audit(actor, "timetable.create", "timetable", result.inserted_id, after=doc)
    return jsonify(
        {
            "success": True,
            "entry": _enrich_timetable(col("timetable").database, [doc])[0],
        }
    ), 201


@bp.put("/timetable/<entry_id>")
@auth_required(["admin"])
def update_timetable(entry_id):
    oid = to_object_id(entry_id)
    entry = col("timetable").find_one({"_id": oid}) if oid else None
    if not entry:
        return error("Timetable entry not found", 404)
    data = json_body()
    fields, message = _timetable_validation(data, existing=entry)
    if message:
        return error(message, 409 if "conflicts" in message else 400)
    actor = current_user()
    before = dict(entry)
    col("timetable").update_one(
        {"_id": entry["_id"]}, {"$set": {**fields, "updatedAt": utcnow()}}
    )
    updated = col("timetable").find_one({"_id": entry["_id"]})
    record_audit(actor, "timetable.update", "timetable", entry["_id"], before=before, after=updated)
    return jsonify(
        {
            "success": True,
            "entry": _enrich_timetable(col("timetable").database, [updated])[0],
        }
    )


@bp.delete("/timetable/<entry_id>")
@auth_required(["admin"])
def delete_timetable(entry_id):
    oid = to_object_id(entry_id)
    entry = col("timetable").find_one({"_id": oid}) if oid else None
    if not entry:
        return error("Timetable entry not found", 404)
    col("timetable").delete_one({"_id": entry["_id"]})
    record_audit(current_user(), "timetable.delete", "timetable", entry["_id"], before=entry)
    return jsonify({"success": True, "message": "Timetable entry removed"})


# ---------------------------------------------------------------------------
# Sessions
# ---------------------------------------------------------------------------


@bp.get("/sessions")
@auth_required(["admin"])
def list_sessions():
    page, limit = pagination(50)
    query: dict = {}
    for key in ("classId", "subjectId", "teacherId"):
        oid = to_object_id(request.args.get(key))
        if oid:
            query[key] = oid
    status = request.args.get("status")
    if status in ("active", "completed", "cancelled"):
        query["status"] = status
    try:
        date_from = parse_date(request.args.get("dateFrom"), "From date")
        date_to = parse_date(request.args.get("dateTo"), "To date")
    except ValueError as exc:
        return error(str(exc))
    if request.args.get("date"):
        query["date"] = request.args["date"]
    else:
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
@auth_required(["admin"])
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
            data.get("teacherId"),
        )
    except SessionError as exc:
        return error(str(exc), exc.status)
    return jsonify(
        {
            "success": True,
            "session": enrich_sessions(col("lecture_sessions").database, [session])[0],
        }
    ), 201


def _session_detail(session_id):
    oid = to_object_id(session_id)
    session = col("lecture_sessions").find_one({"_id": oid}) if oid else None
    if not session:
        return None, error("Session not found", 404)
    records = list(
        col("attendance_records")
        .find({"sessionId": session["_id"]})
        .sort("rollNo", 1)
    )
    student_ids = [r["studentRecordId"] for r in records]
    students = {
        s["_id"]: s
        for s in col("students").find(
            {"_id": {"$in": student_ids}}, {"email": 1, "phone": 1}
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
    return (
        {
            "session": enrich_sessions(col("lecture_sessions").database, [session])[0],
            "records": items,
            "stats": {
                "total": len(records),
                "present": present,
                "absent": len(records) - present,
                "percentage": round((present / len(records)) * 100, 2) if records else 0,
            },
        },
        None,
    )


@bp.get("/sessions/<session_id>")
@auth_required(["admin"])
def get_session(session_id):
    data, session_error = _session_detail(session_id)
    if session_error:
        return session_error
    return jsonify({"success": True, **data})


@bp.patch("/sessions/<session_id>")
@auth_required(["admin"])
def update_session(session_id):
    oid = to_object_id(session_id)
    data = json_body()
    action = clean_str(data.get("action") or data.get("status"), 20).lower()
    try:
        if action in ("complete", "completed"):
            complete_session(
                col("lecture_sessions").database, current_user(), oid, data.get("reason")
            )
        elif action in ("cancel", "cancelled"):
            cancel_session(
                col("lecture_sessions").database,
                current_user(),
                oid,
                data.get("reason"),
            )
        else:
            return error("Action must be complete or cancel")
    except SessionError as exc:
        return error(str(exc), exc.status)
    detail, session_error = _session_detail(session_id)
    if session_error:
        return session_error
    return jsonify({"success": True, **detail})


@bp.delete("/sessions/<session_id>")
@auth_required(["admin"])
def remove_session(session_id):
    try:
        delete_session(
            col("lecture_sessions").database,
            current_user(),
            to_object_id(session_id),
        )
    except SessionError as exc:
        return error(str(exc), exc.status)
    return jsonify({"success": True, "message": "Session deleted"})


# ---------------------------------------------------------------------------
# Reports
# ---------------------------------------------------------------------------


def _report_args():
    class_id = to_object_id(request.args.get("classId"))
    subject_id = to_object_id(request.args.get("subjectId"))
    date_from = parse_date(request.args.get("dateFrom"), "From date")
    date_to = parse_date(request.args.get("dateTo"), "To date")
    return class_id, subject_id, date_from, date_to


@bp.get("/reports/attendance")
@auth_required(["admin"])
def attendance_report():
    db = col("classes").database
    try:
        class_id, subject_id, date_from, date_to = _report_args()
    except ValueError as exc:
        return error(str(exc))
    if class_id:
        return jsonify(
            {
                "success": True,
                "report": class_report(db, class_id, subject_id, date_from, date_to),
            }
        )
    classes = list(col("classes").find({"status": {"$ne": "inactive"}}).sort("name", 1))
    summaries = []
    for klass in classes:
        report = class_report(db, klass["_id"], subject_id, date_from, date_to)
        report.pop("students", None)
        report.pop("sessions", None)
        report.pop("shortageStudents", None)
        summaries.append(report)
    return jsonify({"success": True, "classes": summaries})


@bp.get("/reports/shortage")
@auth_required(["admin"])
def shortage_report():
    db = col("classes").database
    try:
        class_id, subject_id, date_from, date_to = _report_args()
    except ValueError as exc:
        return error(str(exc))
    rows = []
    if class_id:
        report = class_report(db, class_id, subject_id, date_from, date_to)
        for row in report["shortageStudents"]:
            rows.append(
                {
                    **row,
                    "classId": report["classId"],
                    "className": report["className"],
                    "classCode": report["classCode"],
                }
            )
    else:
        for klass in col("classes").find({"status": {"$ne": "inactive"}}).sort("name", 1):
            report = class_report(db, klass["_id"], subject_id, date_from, date_to)
            for row in report["shortageStudents"]:
                rows.append(
                    {
                        **row,
                        "classId": report["classId"],
                        "className": report["className"],
                        "classCode": report["classCode"],
                    }
                )
    rows.sort(key=lambda r: (r.get("className") or "", r.get("percentage") or 0))
    return jsonify({"success": True, "items": rows, "total": len(rows)})


@bp.get("/reports/export")
@auth_required(["admin"])
def export_report():
    db = col("classes").database
    try:
        class_id, subject_id, date_from, date_to = _report_args()
    except ValueError as exc:
        return error(str(exc))
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Class",
            "Roll No",
            "Student",
            "Email",
            "Conducted",
            "Attended",
            "Absent",
            "Percentage",
            "Threshold",
            "Status",
            "Required Consecutive",
        ]
    )
    class_ids = [class_id] if class_id else [
        k["_id"] for k in col("classes").find({"status": {"$ne": "inactive"}})
    ]
    for cid in class_ids:
        report = class_report(db, cid, subject_id, date_from, date_to)
        for row in report["students"]:
            writer.writerow(
                [
                    report["className"],
                    row["studentId"],
                    row["studentName"],
                    row.get("email"),
                    row["conducted"],
                    row["attended"],
                    row["absent"],
                    row["percentage"],
                    row["threshold"],
                    "Shortage" if row["isShortage"] else "OK",
                    row["requiredConsecutive"],
                ]
            )
    return Response(
        buffer.getvalue(),
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename=attendance-report-{date.today().isoformat()}.csv"
        },
    )


# ---------------------------------------------------------------------------
# Audit
# ---------------------------------------------------------------------------


@bp.get("/audit")
@auth_required(["admin"])
def audit_logs():
    page, limit = pagination(50)
    query: dict = {}
    q = clean_str(request.args.get("q"), 100)
    if q:
        regex = re.compile(re.escape(q), re.IGNORECASE)
        query["$or"] = [
            {"actorName": regex},
            {"action": regex},
            {"entityType": regex},
            {"entityId": regex},
        ]
    action = clean_str(request.args.get("action"), 80)
    if action:
        query["action"] = action
    actor_role = request.args.get("actorRole")
    if actor_role in ("admin", "teacher", "student", "system"):
        query["actorRole"] = actor_role
    entity_type = clean_str(request.args.get("entityType"), 60)
    if entity_type:
        query["entityType"] = entity_type
    try:
        date_from = parse_date(request.args.get("dateFrom"), "From date")
        date_to = parse_date(request.args.get("dateTo"), "To date")
    except ValueError as exc:
        return error(str(exc))
    if date_from or date_to:
        match = {}
        if date_from:
            match["$gte"] = __import__("datetime").datetime.fromisoformat(
                f"{date_from}T00:00:00+00:00"
            )
        if date_to:
            match["$lte"] = __import__("datetime").datetime.fromisoformat(
                f"{date_to}T23:59:59+00:00"
            )
        query["timestamp"] = match
    total = col("audit_logs").count_documents(query)
    items = list(
        col("audit_logs")
        .find(query)
        .sort("timestamp", -1)
        .skip((page - 1) * limit)
        .limit(limit)
    )
    return jsonify(
        {
            "success": True,
            "items": docs_out(items),
            "total": total,
            "page": page,
            "limit": limit,
            "pages": max(1, (total + limit - 1) // limit),
        }
    )


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------


@bp.get("/settings")
@auth_required(["admin"])
def get_settings():
    settings = {s["key"]: doc_out(s) for s in col("settings").find()}
    return jsonify(
        {
            "success": True,
            "threshold": get_threshold(),
            "settings": settings,
        }
    )


@bp.put("/settings")
@auth_required(["admin"])
def update_settings():
    data = json_body()
    actor = current_user()
    now = utcnow()
    changes = {}
    if "threshold" in data:
        try:
            threshold = float(data["threshold"])
        except (TypeError, ValueError):
            return error("Attendance threshold must be a number")
        if threshold < 1 or threshold > 100:
            return error("Attendance threshold must be between 1 and 100")
        before = col("settings").find_one({"key": "attendance_threshold"})
        col("settings").update_one(
            {"key": "attendance_threshold"},
            {"$set": {"value": threshold, "updatedAt": now, "updatedBy": actor["_id"]}},
            upsert=True,
        )
        changes["threshold"] = threshold
        record_audit(
            actor,
            "settings.update",
            "settings",
            "attendance_threshold",
            before=before,
            after={"key": "attendance_threshold", "value": threshold},
        )
    if "institutionName" in data:
        value = clean_str(data.get("institutionName"), 160)
        if not value:
            return error("Institution name cannot be empty")
        before = col("settings").find_one({"key": "institution_name"})
        col("settings").update_one(
            {"key": "institution_name"},
            {"$set": {"value": value, "updatedAt": now, "updatedBy": actor["_id"]}},
            upsert=True,
        )
        changes["institutionName"] = value
        record_audit(
            actor,
            "settings.update",
            "settings",
            "institution_name",
            before=before,
            after={"key": "institution_name", "value": value},
        )
    if not changes:
        return error("No supported settings were provided")
    return jsonify(
        {
            "success": True,
            "message": "Settings updated",
            "threshold": get_threshold(),
        }
    )
