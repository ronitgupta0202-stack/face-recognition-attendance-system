"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Pencil,
  Plus,
  ScanFace,
  Search,
  UserX,
  Users,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi, useDebouncedValue } from "@/lib/hooks";
import type { ClassItem, Paginated, StudentItem } from "@/lib/types";
import { useToast } from "@/components/providers";
import { FaceRegistrationCamera } from "@/components/CameraCapture";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  Select,
  SkeletonRows,
  StatusBadge,
  TableWrap,
} from "@/components/ui";

interface StudentListResponse extends Paginated<StudentItem> {
  classes: ClassItem[];
}

interface StudentFormState {
  studentId: string;
  studentName: string;
  email: string;
  phone: string;
  classId: string;
  department: string;
  semester: string;
  section: string;
  guardianName: string;
  guardianPhone: string;
  password: string;
  status: string;
}

const emptyForm: StudentFormState = {
  studentId: "",
  studentName: "",
  email: "",
  phone: "",
  classId: "",
  department: "",
  semester: "",
  section: "",
  guardianName: "",
  guardianPhone: "",
  password: "",
  status: "active",
};

export default function AdminStudentsPage() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [classId, setClassId] = useState("");
  const [status, setStatus] = useState("");
  const search = useDebouncedValue(q);
  const [modal, setModal] = useState<{ mode: "create" | "edit"; student?: StudentItem } | null>(null);
  const [form, setForm] = useState<StudentFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [faceStudent, setFaceStudent] = useState<StudentItem | null>(null);
  const [faceImages, setFaceImages] = useState<string[]>([]);
  const [faceSaving, setFaceSaving] = useState(false);
  const [faceError, setFaceError] = useState<string | null>(null);
  const [accountStudent, setAccountStudent] = useState<StudentItem | null>(null);
  const [accountPassword, setAccountPassword] = useState("");
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [deactivateStudent, setDeactivateStudent] = useState<StudentItem | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [oneTime, setOneTime] = useState<{ title: string; email: string; password: string } | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, classId, status]);

  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (search) params.set("q", search);
  if (classId) params.set("classId", classId);
  if (status) params.set("status", status);
  const { data, loading, error, reload } = useApi<StudentListResponse>(`/admin/students?${params.toString()}`);

  const classes = useMemo(() => data?.classes || [], [data?.classes]);

  const classOptions = useMemo(
    () => classes.map((klass) => ({ id: klass.id, label: `${klass.name} (${klass.code})` })),
    [classes]
  );

  const openCreate = () => {
    setForm({ ...emptyForm, classId: classes[0]?.id || "" });
    setFormError(null);
    setModal({ mode: "create" });
  };

  const openEdit = (student: StudentItem) => {
    setForm({
      studentId: student.studentId,
      studentName: student.studentName,
      email: student.email,
      phone: student.phone || "",
      classId: student.classId,
      department: student.department || "",
      semester: student.semester || "",
      section: student.section || "",
      guardianName: student.guardianName || "",
      guardianPhone: student.guardianPhone || "",
      password: "",
      status: student.status,
    });
    setFormError(null);
    setModal({ mode: "edit", student });
  };

  const update = (key: keyof StudentFormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const saveStudent = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload: Record<string, unknown> = {
        studentId: form.studentId.trim(),
        studentName: form.studentName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        classId: form.classId,
        department: form.department.trim() || null,
        semester: form.semester.trim() || null,
        section: form.section.trim() || null,
        guardianName: form.guardianName.trim() || null,
        guardianPhone: form.guardianPhone.trim() || null,
      };
      if (modal?.mode === "create") {
        if (form.password.trim()) payload.password = form.password;
        const response = await api.post<{
          student: StudentItem;
          temporaryPassword?: string;
          message: string;
        }>("/admin/students", payload);
        setModal(null);
        await reload();
        if (response.temporaryPassword) {
          setOneTime({
            title: "Student account created",
            email: form.email.trim(),
            password: response.temporaryPassword,
          });
        } else {
          toast.success("Student created successfully");
        }
      } else if (modal?.student) {
        payload.status = form.status;
        await api.put(`/admin/students/${modal.student.id}`, payload);
        setModal(null);
        await reload();
        toast.success("Student updated successfully");
      }
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to save the student");
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async () => {
    if (!deactivateStudent) return;
    setDeactivating(true);
    try {
      await api.delete(`/admin/students/${deactivateStudent.id}`);
      setDeactivateStudent(null);
      await reload();
      toast.success("Student deactivated; attendance history was preserved");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to deactivate the student");
    } finally {
      setDeactivating(false);
    }
  };

  const saveFace = async () => {
    if (!faceStudent) return;
    if (faceImages.length < 3) {
      setFaceError("Capture at least three photos before registering the face.");
      return;
    }
    setFaceSaving(true);
    setFaceError(null);
    try {
      const response = await api.post<{ message: string; faceImageCount: number }>(
        `/admin/students/${faceStudent.id}/face`,
        { images: faceImages }
      );
      setFaceStudent(null);
      setFaceImages([]);
      await reload();
      toast.success(response.message || "Face registered successfully");
    } catch (err) {
      setFaceError(err instanceof ApiError ? err.message : "Unable to register the face");
    } finally {
      setFaceSaving(false);
    }
  };

  const saveAccount = async () => {
    if (!accountStudent) return;
    setAccountSaving(true);
    setAccountError(null);
    try {
      const payload = accountPassword.trim() ? { password: accountPassword } : {};
      const response = await api.post<{
        message: string;
        temporaryPassword?: string;
      }>(`/admin/students/${accountStudent.id}/account`, payload);
      const email = accountStudent.email;
      setAccountStudent(null);
      setAccountPassword("");
      await reload();
      if (response.temporaryPassword) {
        setOneTime({
          title: "Student portal password",
          email,
          password: response.temporaryPassword,
        });
      } else {
        toast.success(response.message || "Student account is ready");
      }
    } catch (err) {
      setAccountError(err instanceof ApiError ? err.message : "Unable to update the account");
    } finally {
      setAccountSaving(false);
    }
  };

  const copyPassword = async () => {
    if (!oneTime) return;
    try {
      await navigator.clipboard.writeText(oneTime.password);
      toast.success("Password copied to clipboard");
    } catch {
      toast.error("Copy is not available in this browser");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Students"
        description="Maintain student records, portal access, face samples, and class membership."
        actions={
          <Button onClick={openCreate} icon={<Plus className="h-3.5 w-3.5" />}>
            Add student
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}

      <Card>
        <div className="toolbar">
          <div className="field" style={{ flexBasis: 240, maxWidth: 320 }}>
            <label className="label" htmlFor="student-search">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="student-search"
                className="input pl-8"
                placeholder="Name, roll number, email, phone"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
          </div>
          <Select
            label="Class"
            value={classId}
            onChange={(event) => setClassId(event.target.value)}
          >
            <option value="">All classes</option>
            {classes.map((klass) => (
              <option key={klass.id} value={klass.id}>
                {klass.name} ({klass.code})
              </option>
            ))}
          </Select>
          <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
          <div className="toolbar-actions">
            <Badge tone="neutral">{data?.total ?? 0} students</Badge>
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={7} />
        ) : data?.items.length ? (
          <>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Class</th>
                    <th>Contact</th>
                    <th>Portal</th>
                    <th>Face</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((student) => (
                    <tr key={student.id}>
                      <td>
                        <div className="table-primary">{student.studentName}</div>
                        <div className="table-secondary">
                          {student.studentId} · {student.department || "No department"}
                        </div>
                      </td>
                      <td>
                        <div className="table-primary">{student.className || "—"}</div>
                        <div className="table-secondary">
                          {student.classCode || ""} {student.semester ? `· Sem ${student.semester}` : ""}
                        </div>
                      </td>
                      <td>
                        <div className="text-[11px] text-slate-600">{student.email}</div>
                        <div className="table-secondary">{student.phone || "No phone"}</div>
                      </td>
                      <td>
                        <Badge tone={student.hasAccount ? "good" : "neutral"}>
                          {student.hasAccount ? "Linked" : "Not linked"}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={student.hasFace ? "good" : "warn"}>
                          {student.hasFace ? `${student.faceImageCount || "Registered"}` : "Pending"}
                        </Badge>
                      </td>
                      <td>
                        <StatusBadge status={student.status} />
                      </td>
                      <td>
                        <div className="table-actions">
                          <button className="icon-btn" title="Edit student" onClick={() => openEdit(student)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            className="icon-btn"
                            title="Register face"
                            onClick={() => {
                              setFaceStudent(student);
                              setFaceImages([]);
                              setFaceError(null);
                            }}
                          >
                            <ScanFace className="h-3.5 w-3.5" />
                          </button>
                          <button
                            className="icon-btn"
                            title={student.hasAccount ? "Reset portal password" : "Create portal account"}
                            onClick={() => {
                              setAccountStudent(student);
                              setAccountPassword("");
                              setAccountError(null);
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          {student.status === "active" && (
                            <button
                              className="icon-btn text-red-600 hover:bg-red-50 hover:text-red-700"
                              title="Deactivate student"
                              onClick={() => setDeactivateStudent(student)}
                            >
                              <UserX className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
          </>
        ) : (
          <EmptyState
            icon={<Users />}
            title="No students found"
            message={search || classId || status ? "No student matches the current filters." : "Add the first student record to begin."}
            action={
              <Button onClick={openCreate} size="sm" icon={<Plus className="h-3.5 w-3.5" />}>
                Add student
              </Button>
            }
          />
        )}
      </Card>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === "edit" ? "Edit student" : "Add student"}
        description={
          modal?.mode === "edit"
            ? "Changes to roll number or class are blocked after attendance exists."
            : "A portal account is created with the student record. Leave the password blank to generate one."
        }
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={saveStudent} loading={saving}>
              {modal?.mode === "edit" ? "Save changes" : "Create student"}
            </Button>
          </>
        }
      >
        <div className="stack">
          {formError && <ErrorAlert message={formError} />}
          <div className="form-grid">
            <Input
              label="Roll number"
              value={form.studentId}
              onChange={(event) => update("studentId", event.target.value)}
              required
            />
            <Input
              label="Full name"
              value={form.studentName}
              onChange={(event) => update("studentName", event.target.value)}
              required
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(event) => update("email", event.target.value)}
              required
            />
            <Input
              label="Phone"
              value={form.phone}
              onChange={(event) => update("phone", event.target.value)}
            />
            <Select
              label="Class"
              value={form.classId}
              onChange={(event) => update("classId", event.target.value)}
              required
            >
              <option value="">Select a class</option>
              {classOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Input
              label="Department"
              value={form.department}
              onChange={(event) => update("department", event.target.value)}
              hint="Defaults to the class department."
            />
            <Input
              label="Semester"
              value={form.semester}
              onChange={(event) => update("semester", event.target.value)}
              hint="Defaults to the class semester."
            />
            <Input
              label="Section"
              value={form.section}
              onChange={(event) => update("section", event.target.value)}
            />
            <Input
              label="Guardian name"
              value={form.guardianName}
              onChange={(event) => update("guardianName", event.target.value)}
            />
            <Input
              label="Guardian phone"
              value={form.guardianPhone}
              onChange={(event) => update("guardianPhone", event.target.value)}
            />
            {modal?.mode === "create" ? (
              <Input
                label="Initial password"
                type="password"
                value={form.password}
                onChange={(event) => update("password", event.target.value)}
                hint="Optional. Must meet the password policy if supplied."
                autoComplete="new-password"
              />
            ) : (
              <Select label="Status" value={form.status} onChange={(event) => update("status", event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            )}
          </div>
          {modal?.mode === "edit" && (
            <Notice tone="info">
              Attendance history is preserved when a student is deactivated. Reactivating an account does
              not restore previously revoked sessions.
            </Notice>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(faceStudent)}
        onClose={() => {
          setFaceStudent(null);
          setFaceImages([]);
          setFaceError(null);
        }}
        title="Register face samples"
        description={faceStudent ? `${faceStudent.studentName} · ${faceStudent.studentId}` : undefined}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setFaceStudent(null);
                setFaceImages([]);
              }}
              disabled={faceSaving}
            >
              Cancel
            </Button>
            <Button
              onClick={saveFace}
              loading={faceSaving}
              disabled={faceImages.length < 3}
              icon={<ScanFace className="h-4 w-4" />}
            >
              Register face
            </Button>
          </>
        }
      >
        <div className="stack">
          {faceError && <ErrorAlert message={faceError} />}
          {faceStudent?.hasFace && (
            <Notice tone="warn">
              This student already has {faceStudent.faceImageCount || "registered"} face sample
              {faceStudent.faceImageCount === 1 ? "" : "s"}. Registering again will replace the existing samples.
            </Notice>
          )}
          <FaceRegistrationCamera images={faceImages} onChange={setFaceImages} max={4} busy={faceSaving} />
          <Notice tone="info">
            Use the student&apos;s own face, with no other person in frame. Good, even lighting produces the
            most reliable embeddings.
          </Notice>
        </div>
      </Modal>

      <Modal
        open={Boolean(accountStudent)}
        onClose={() => {
          setAccountStudent(null);
          setAccountPassword("");
          setAccountError(null);
        }}
        title={accountStudent?.hasAccount ? "Reset portal password" : "Create portal account"}
        description={accountStudent ? `${accountStudent.studentName} · ${accountStudent.email}` : undefined}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setAccountStudent(null);
                setAccountPassword("");
              }}
              disabled={accountSaving}
            >
              Cancel
            </Button>
            <Button onClick={saveAccount} loading={accountSaving} icon={<KeyRound className="h-4 w-4" />}>
              {accountStudent?.hasAccount ? "Reset password" : "Create account"}
            </Button>
          </>
        }
      >
        <div className="stack">
          {accountError && <ErrorAlert message={accountError} />}
          <Notice tone="info">
            {accountStudent?.hasAccount
              ? "Resetting the password revokes all other active sessions for this student."
              : "The student will be able to sign in with this email address after the account is created."}
          </Notice>
          <Input
            label="New password"
            type="password"
            value={accountPassword}
            onChange={(event) => setAccountPassword(event.target.value)}
            placeholder="Leave blank to generate"
            hint="Optional. A generated password is shown once after saving."
            autoComplete="new-password"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(deactivateStudent)}
        onClose={() => setDeactivateStudent(null)}
        title="Deactivate student"
        description={deactivateStudent ? `${deactivateStudent.studentName} · ${deactivateStudent.studentId}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeactivateStudent(null)} disabled={deactivating}>
              Keep active
            </Button>
            <Button variant="danger" onClick={deactivate} loading={deactivating} icon={<UserX className="h-4 w-4" />}>
              Deactivate
            </Button>
          </>
        }
      >
        <Notice tone="warn">
          The portal account will be disabled and active sessions revoked. Attendance history remains intact.
          The student can be reactivated later from the edit dialog.
        </Notice>
      </Modal>

      <Modal
        open={Boolean(oneTime)}
        onClose={() => setOneTime(null)}
        title={oneTime?.title || "Temporary password"}
        description="This password is shown once. Share it securely with the account holder."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={copyPassword} icon={<Copy className="h-4 w-4" />}>
              Copy password
            </Button>
            <Button onClick={() => setOneTime(null)} icon={<CheckCircle2 className="h-4 w-4" />}>
              Done
            </Button>
          </>
        }
      >
        {oneTime && (
          <div className="stack">
            <div>
              <p className="label">Email</p>
              <p className="mt-1 text-[12px] text-slate-700">{oneTime.email}</p>
            </div>
            <div>
              <p className="label">Temporary password</p>
              <div className="mt-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[13px] font-semibold text-slate-800">
                {oneTime.password}
              </div>
            </div>
            <Notice tone="warn">
              The account is flagged to change this password after sign-in. It cannot be retrieved again
              from this screen.
            </Notice>
          </div>
        )}
      </Modal>
    </>
  );
}
