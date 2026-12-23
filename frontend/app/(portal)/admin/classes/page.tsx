"use client";

import { useState } from "react";
import { BookOpen, Pencil, Plus, School, Trash2, Users } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassItem } from "@/lib/types";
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
} from "@/components/ui";

interface ClassForm {
  code: string;
  name: string;
  department: string;
  semester: string;
  section: string;
  academicYear: string;
  status: string;
}

const emptyForm: ClassForm = {
  code: "",
  name: "",
  department: "",
  semester: "1",
  section: "",
  academicYear: "",
  status: "active",
};

export default function AdminClassesPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<{ items: ClassItem[] }>("/admin/classes");
  const [modal, setModal] = useState<{ mode: "create" | "edit"; klass?: ClassItem } | null>(null);
  const [form, setForm] = useState<ClassForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteClass, setDeleteClass] = useState<ClassItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const items = data?.items || [];
  const totalStudents = items.reduce((sum, item) => sum + (item.studentCount || 0), 0);
  const totalSubjects = items.reduce((sum, item) => sum + (item.subjectCount || 0), 0);

  const openCreate = () => {
    setForm(emptyForm);
    setFormError(null);
    setModal({ mode: "create" });
  };

  const openEdit = (klass: ClassItem) => {
    setForm({
      code: klass.code,
      name: klass.name,
      department: klass.department || "",
      semester: String(klass.semester ?? "1"),
      section: klass.section || "",
      academicYear: klass.academicYear || "",
      status: klass.status || "active",
    });
    setFormError(null);
    setModal({ mode: "edit", klass });
  };

  const update = (key: keyof ClassForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        department: form.department.trim() || null,
        semester: Number(form.semester) || 1,
        section: form.section.trim() || null,
        academicYear: form.academicYear.trim() || null,
        status: form.status,
      };
      if (modal?.mode === "create") {
        await api.post("/admin/classes", payload);
        toast.success("Class created");
      } else if (modal?.klass) {
        await api.put(`/admin/classes/${modal.klass.id}`, payload);
        toast.success("Class updated");
      }
      setModal(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to save the class");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteClass) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/classes/${deleteClass.id}`);
      setDeleteClass(null);
      await reload();
      toast.success("Class deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to delete the class");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Academic setup"
        title="Classes"
        description="Define the student groups that own subjects, timetables, and attendance records."
        actions={
          <Button onClick={openCreate} icon={<Plus className="h-3.5 w-3.5" />}>
            Add class
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}

      <div className="stat-grid mb-4" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        <StatCard label="Classes" value={items.length} detail="Configured groups" icon={<School />} tone="navy" />
        <StatCard label="Students" value={totalStudents} detail="Active class members" icon={<Users />} tone="green" />
        <StatCard label="Subjects" value={totalSubjects} detail="Assigned across classes" icon={<BookOpen />} tone="blue" />
      </div>

      <Card>
        <CardHeader
          title="Class register"
          description="Codes are unique. A class with students or subjects must be deactivated instead of deleted."
        />
        {loading ? (
          <SkeletonRows rows={6} />
        ) : items.length ? (
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Department</th>
                  <th>Semester / section</th>
                  <th>Academic year</th>
                  <th>Students</th>
                  <th>Subjects</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((klass) => (
                  <tr key={klass.id}>
                    <td>
                      <div className="table-primary">{klass.name}</div>
                      <div className="table-secondary">{klass.code}</div>
                    </td>
                    <td>{klass.department || "—"}</td>
                    <td>
                      {klass.semester ? `Semester ${klass.semester}` : "—"}
                      {klass.section ? ` · ${klass.section}` : ""}
                    </td>
                    <td>{klass.academicYear || "—"}</td>
                    <td>
                      <Badge tone="neutral">{klass.studentCount || 0}</Badge>
                    </td>
                    <td>
                      <Badge tone="info">{klass.subjectCount || 0}</Badge>
                    </td>
                    <td>
                      <StatusBadge status={klass.status} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <button className="icon-btn" title="Edit class" onClick={() => openEdit(klass)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="icon-btn text-red-600 hover:bg-red-50 hover:text-red-700"
                          title="Delete class"
                          onClick={() => setDeleteClass(klass)}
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
            icon={<School />}
            title="No classes yet"
            message="Create a class before adding students or subjects."
            action={
              <Button onClick={openCreate} size="sm" icon={<Plus className="h-3.5 w-3.5" />}>
                Add class
              </Button>
            }
          />
        )}
      </Card>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === "edit" ? "Edit class" : "Add class"}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} loading={saving}>
              {modal?.mode === "edit" ? "Save changes" : "Create class"}
            </Button>
          </>
        }
      >
        <div className="stack">
          {formError && <ErrorAlert message={formError} />}
          <div className="form-grid">
            <Input
              label="Class code"
              value={form.code}
              onChange={(event) => update("code", event.target.value)}
              placeholder="e.g. BCA-3A"
              required
            />
            <Input
              label="Class name"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="e.g. BCA Semester 3 — Section A"
              required
            />
            <Input
              label="Department"
              value={form.department}
              onChange={(event) => update("department", event.target.value)}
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
              label="Section"
              value={form.section}
              onChange={(event) => update("section", event.target.value)}
            />
            <Input
              label="Academic year"
              value={form.academicYear}
              onChange={(event) => update("academicYear", event.target.value)}
              placeholder="e.g. 2026–27"
            />
            {modal?.mode === "edit" && (
              <Select label="Status" value={form.status} onChange={(event) => update("status", event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteClass)}
        onClose={() => setDeleteClass(null)}
        title="Delete class"
        description={deleteClass ? `${deleteClass.name} (${deleteClass.code})` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteClass(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove} loading={deleting} icon={<Trash2 className="h-4 w-4" />}>
              Delete
            </Button>
          </>
        }
      >
        <Notice tone="warn">
          Deletion is only permitted when the class has no students and no subjects. Otherwise, edit the
          class and set its status to inactive.
        </Notice>
      </Modal>
    </>
  );
}
