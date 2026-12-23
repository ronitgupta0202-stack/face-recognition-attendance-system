"use client";

import { useMemo, useState } from "react";
import { BookOpen, CalendarCheck2, Layers, Pencil, Plus, Search, Trash2, UserCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi, useDebouncedValue } from "@/lib/hooks";
import type { ClassItem, Paginated, SubjectItem, UserItem } from "@/lib/types";
import { useToast } from "@/components/providers";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  Input,
  Modal,
  Notice,
  PageHeader,
  Select,
  SkeletonRows,
  StatCard,
  StatusBadge,
  TableWrap,
  Textarea,
} from "@/components/ui";

interface SubjectForm {
  classId: string;
  code: string;
  name: string;
  teacherId: string;
  semester: string;
  credits: string;
  room: string;
  description: string;
  status: string;
}

const emptyForm: SubjectForm = {
  classId: "",
  code: "",
  name: "",
  teacherId: "",
  semester: "1",
  credits: "",
  room: "",
  description: "",
  status: "active",
};

export default function AdminSubjectsPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const search = useDebouncedValue(q);
  const [classFilter, setClassFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (classFilter) params.set("classId", classFilter);
  if (teacherFilter) params.set("teacherId", teacherFilter);
  if (statusFilter) params.set("status", statusFilter);
  const suffix = params.toString() ? `?${params.toString()}` : "";

  const { data, loading, error, reload } = useApi<{ items: SubjectItem[] }>(`/admin/subjects${suffix}`);
  const classesApi = useApi<{ items: ClassItem[] }>("/admin/classes");
  const teachersApi = useApi<Paginated<UserItem>>("/admin/users?role=teacher&status=active&limit=100");

  const classes = useMemo(() => classesApi.data?.items || [], [classesApi.data?.items]);
  const teachers = teachersApi.data?.items || [];
  const items = data?.items || [];

  const [modal, setModal] = useState<{ mode: "create" | "edit"; subject?: SubjectItem } | null>(null);
  const [form, setForm] = useState<SubjectForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteSubject, setDeleteSubject] = useState<SubjectItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const openCreate = () => {
    const firstClass = classes[0];
    setForm({
      ...emptyForm,
      classId: classFilter || firstClass?.id || "",
      semester: String(firstClass?.semester || 1),
    });
    setFormError(null);
    setModal({ mode: "create" });
  };

  const openEdit = (subject: SubjectItem) => {
    setForm({
      classId: subject.classId,
      code: subject.code,
      name: subject.name,
      teacherId: subject.teacherId,
      semester: String(subject.semester ?? "1"),
      credits: subject.credits || "",
      room: subject.room || "",
      description: subject.description || "",
      status: subject.status || "active",
    });
    setFormError(null);
    setModal({ mode: "edit", subject });
  };

  const update = (key: keyof SubjectForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onClassChange = (classId: string) => {
    const klass = classMap.get(classId);
    setForm((current) => ({
      ...current,
      classId,
      semester: klass?.semester ? String(klass.semester) : current.semester,
    }));
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        classId: form.classId,
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        teacherId: form.teacherId,
        semester: Number(form.semester) || 1,
        credits: form.credits.trim() || null,
        room: form.room.trim() || null,
        description: form.description.trim() || null,
        status: form.status,
      };
      if (modal?.mode === "create") {
        await api.post("/admin/subjects", payload);
        toast.success("Subject created");
      } else if (modal?.subject) {
        await api.put(`/admin/subjects/${modal.subject.id}`, payload);
        toast.success("Subject updated");
      }
      setModal(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to save the subject");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteSubject) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/subjects/${deleteSubject.id}`);
      setDeleteSubject(null);
      await reload();
      toast.success("Subject deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to delete the subject");
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = items.filter((item) => item.status === "active").length;
  const sessionTotal = items.reduce((sum, item) => sum + (item.sessionCount || 0), 0);
  const filtered = Boolean(search || classFilter || teacherFilter || statusFilter);

  return (
    <>
      <PageHeader
        eyebrow="Academic setup"
        title="Subjects"
        description="Assign subjects to a class and a teacher. Teachers can only start lectures for their assigned subjects."
        actions={
          <Button onClick={openCreate} icon={<Plus className="h-3.5 w-3.5" />} disabled={!classes.length || !teachers.length}>
            Add subject
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}
      {!loading && (!classes.length || !teachers.length) && (
        <div className="mb-4">
          <Notice tone="warn">
            {!classes.length && "Create a class first. "}
            {!teachers.length && "Create an active teacher account first. "}
            Both are required before subjects can be added.
          </Notice>
        </div>
      )}

      <div className="stat-grid mb-4" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        <StatCard label="Subjects" value={items.length} detail="In the current view" icon={<BookOpen />} tone="navy" />
        <StatCard label="Active" value={activeCount} detail="Available for sessions" icon={<UserCheck />} tone="green" />
        <StatCard label="Lectures held" value={sessionTotal} detail="Completed across subjects" icon={<CalendarCheck2 />} tone="blue" />
      </div>

      <Card>
        <div className="toolbar">
          <div className="field" style={{ flexBasis: 230, maxWidth: 310 }}>
            <label className="label" htmlFor="subject-search">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="subject-search"
                className="input pl-8"
                placeholder="Subject name or code"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
          </div>
          <Select label="Class" value={classFilter} onChange={(event) => setClassFilter(event.target.value)}>
            <option value="">All classes</option>
            {classes.map((klass) => (
              <option key={klass.id} value={klass.id}>{klass.code} — {klass.name}</option>
            ))}
          </Select>
          <Select label="Teacher" value={teacherFilter} onChange={(event) => setTeacherFilter(event.target.value)}>
            <option value="">All teachers</option>
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>{teacher.name}</option>
            ))}
          </Select>
          <Select label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
          <div className="toolbar-actions">
            <Badge tone="neutral">{items.length} subjects</Badge>
          </div>
        </div>

        <CardHeader
          title="Subject register"
          description="Changing a subject's class is blocked after lectures have been held."
        />

        {loading ? (
          <SkeletonRows rows={7} />
        ) : items.length ? (
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Class</th>
                  <th>Teacher</th>
                  <th>Semester</th>
                  <th>Room</th>
                  <th>Lectures</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((subject) => (
                  <tr key={subject.id}>
                    <td>
                      <div className="table-primary">{subject.name}</div>
                      <div className="table-secondary">
                        {subject.code}
                        {subject.credits ? ` · ${subject.credits} credits` : ""}
                      </div>
                    </td>
                    <td>
                      <div className="table-primary">{subject.classCode || "—"}</div>
                      <div className="table-secondary">{subject.className}</div>
                    </td>
                    <td>{subject.teacherName || "Unassigned"}</td>
                    <td>{subject.semester ? `Sem ${subject.semester}` : "—"}</td>
                    <td>{subject.room || "—"}</td>
                    <td>
                      <Badge tone="info">{subject.sessionCount || 0}</Badge>
                    </td>
                    <td>
                      <StatusBadge status={subject.status || "active"} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <button className="icon-btn" title="Edit subject" onClick={() => openEdit(subject)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="icon-btn text-red-600 hover:bg-red-50 hover:text-red-700"
                          title="Delete subject"
                          onClick={() => setDeleteSubject(subject)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <EmptyState
            icon={<Layers />}
            title={filtered ? "No matching subjects" : "No subjects yet"}
            message={
              filtered
                ? "Adjust the filters to see more subjects."
                : "Create a subject to connect a class, a teacher, and a timetable."
            }
            action={
              !filtered && classes.length && teachers.length ? (
                <Button onClick={openCreate} size="sm" icon={<Plus className="h-3.5 w-3.5" />}>
                  Add subject
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === "edit" ? "Edit subject" : "Add subject"}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} loading={saving}>
              {modal?.mode === "edit" ? "Save changes" : "Create subject"}
            </Button>
          </>
        }
      >
        <div className="stack">
          {formError && <ErrorAlert message={formError} />}
          <div className="form-grid">
            <Select
              label="Class"
              value={form.classId}
              onChange={(event) => onClassChange(event.target.value)}
              required
            >
              <option value="">Select a class</option>
              {classes.map((klass) => (
                <option key={klass.id} value={klass.id}>{klass.code} — {klass.name}</option>
              ))}
            </Select>
            <Select
              label="Teacher"
              value={form.teacherId}
              onChange={(event) => update("teacherId", event.target.value)}
              required
            >
              <option value="">Select a teacher</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}{teacher.department ? ` — ${teacher.department}` : ""}
                </option>
              ))}
            </Select>
            <Input
              label="Subject code"
              value={form.code}
              onChange={(event) => update("code", event.target.value)}
              placeholder="e.g. BCA301"
              required
            />
            <Input
              label="Subject name"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="e.g. Data Structures"
              required
            />
            <Input
              label="Semester"
              type="number"
              min={1}
              max={12}
              value={form.semester}
              onChange={(event) => update("semester", event.target.value)}
            />
            <Input
              label="Credits"
              value={form.credits}
              onChange={(event) => update("credits", event.target.value)}
              placeholder="e.g. 4"
            />
            <Input
              label="Room"
              value={form.room}
              onChange={(event) => update("room", event.target.value)}
            />
            {modal?.mode === "edit" && (
              <Select label="Status" value={form.status} onChange={(event) => update("status", event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            )}
          </div>
          <Textarea
            label="Description"
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            rows={3}
            placeholder="Optional syllabus or scope notes"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteSubject)}
        onClose={() => setDeleteSubject(null)}
        title="Delete subject"
        description={deleteSubject ? `${deleteSubject.code} — ${deleteSubject.name}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteSubject(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove} loading={deleting} icon={<Trash2 className="h-4 w-4" />}>
              Delete
            </Button>
          </>
        }
      >
        <Notice tone="warn">
          Subjects with lecture history or timetable entries cannot be deleted. Set the subject to
          inactive instead to preserve attendance history.
        </Notice>
      </Modal>
    </>
  );
}
