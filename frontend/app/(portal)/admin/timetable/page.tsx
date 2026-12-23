"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Clock, MapPin, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { api, ApiError, formatTime } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassItem, Paginated, SubjectItem, TimetableItem, UserItem } from "@/lib/types";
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
} from "@/components/ui";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

interface SlotForm {
  classId: string;
  subjectId: string;
  day: string;
  startTime: string;
  endTime: string;
  room: string;
}

const emptyForm: SlotForm = {
  classId: "",
  subjectId: "",
  day: "Monday",
  startTime: "09:00",
  endTime: "10:00",
  room: "",
};

export default function AdminTimetablePage() {
  const toast = useToast();
  const [classFilter, setClassFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const timetableApi = useApi<{ items: TimetableItem[]; days: string[] }>("/admin/timetable");
  const classesApi = useApi<{ items: ClassItem[] }>("/admin/classes");
  const teachersApi = useApi<Paginated<UserItem>>("/admin/users?role=teacher&status=active&limit=100");
  const subjectsApi = useApi<{ items: SubjectItem[] }>("/admin/subjects");

  const classes = classesApi.data?.items || [];
  const teachers = teachersApi.data?.items || [];
  const subjects = subjectsApi.data?.items || [];
  const items = timetableApi.data?.items || [];
  const loading = timetableApi.loading || classesApi.loading || teachersApi.loading || subjectsApi.loading;
  const error = timetableApi.error || classesApi.error || subjectsApi.error;

  const [modal, setModal] = useState<{ mode: "create" | "edit"; entry?: TimetableItem } | null>(null);
  const [form, setForm] = useState<SlotForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteEntry, setDeleteEntry] = useState<TimetableItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const visible = items.filter(
    (entry) =>
      (!classFilter || entry.classId === classFilter) &&
      (!teacherFilter || entry.teacherId === teacherFilter)
  );

  const byDay = useMemo(() => {
    const map: Record<string, TimetableItem[]> = {};
    for (const day of DAYS) map[day] = [];
    for (const entry of visible) {
      if (map[entry.day]) map[entry.day].push(entry);
    }
    for (const day of DAYS) {
      map[day].sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [visible]);

  const activeClasses = new Set(visible.map((entry) => entry.classId)).size;
  const activeTeachers = new Set(visible.map((entry) => entry.teacherId)).size;

  const formSubjects = subjects.filter(
    (subject) =>
      subject.classId === form.classId &&
      (subject.status === "active" || subject.id === modal?.entry?.subjectId)
  );

  const selectedSubject = subjects.find((subject) => subject.id === form.subjectId);

  const openCreate = () => {
    const klass = classes.find((item) => item.id === classFilter) || classes[0];
    const firstSubject = subjects.find(
      (subject) => subject.classId === klass?.id && subject.status === "active"
    );
    setForm({
      classId: klass?.id || "",
      subjectId: firstSubject?.id || "",
      day: "Monday",
      startTime: "09:00",
      endTime: "10:00",
      room: firstSubject?.room || "",
    });
    setFormError(null);
    setModal({ mode: "create" });
  };

  const openEdit = (entry: TimetableItem) => {
    setForm({
      classId: entry.classId,
      subjectId: entry.subjectId,
      day: entry.day,
      startTime: entry.startTime,
      endTime: entry.endTime,
      room: entry.room || "",
    });
    setFormError(null);
    setModal({ mode: "edit", entry });
  };

  const update = (key: keyof SlotForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onClassChange = (classId: string) => {
    const firstSubject = subjects.find(
      (subject) => subject.classId === classId && subject.status === "active"
    );
    setForm((current) => ({
      ...current,
      classId,
      subjectId: firstSubject?.id || "",
      room: firstSubject?.room || "",
    }));
  };

  const onSubjectChange = (subjectId: string) => {
    const subject = subjects.find((item) => item.id === subjectId);
    setForm((current) => ({
      ...current,
      subjectId,
      room: subject?.room || current.room,
    }));
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        classId: form.classId,
        subjectId: form.subjectId,
        day: form.day,
        startTime: form.startTime,
        endTime: form.endTime,
        room: form.room.trim() || null,
      };
      if (modal?.mode === "create") {
        await api.post("/admin/timetable", payload);
        toast.success("Timetable slot added");
      } else if (modal?.entry) {
        await api.put(`/admin/timetable/${modal.entry.id}`, payload);
        toast.success("Timetable slot updated");
      }
      setModal(null);
      await timetableApi.reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to save the timetable slot");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteEntry) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/timetable/${deleteEntry.id}`);
      setDeleteEntry(null);
      await timetableApi.reload();
      toast.success("Timetable slot removed");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to remove the slot");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Academic setup"
        title="Timetable"
        description="Publish weekly class slots. A class and its teacher cannot be double-booked at the same time."
        actions={
          <Button onClick={openCreate} icon={<Plus className="h-3.5 w-3.5" />} disabled={!classes.length || !subjects.length}>
            Add slot
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}
      {!loading && (!classes.length || !subjects.length) && (
        <div className="mb-4">
          <Notice tone="warn">
            {!classes.length && "Create a class first. "}
            {!subjects.length && "Create a subject with an assigned teacher first. "}
            Timetable slots require both.
          </Notice>
        </div>
      )}

      <div className="stat-grid mb-4" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        <StatCard label="Weekly slots" value={visible.length} detail="In the current view" icon={<CalendarDays />} tone="navy" />
        <StatCard label="Classes scheduled" value={activeClasses} detail="Distinct classes" icon={<CalendarDays />} tone="blue" />
        <StatCard label="Teachers scheduled" value={activeTeachers} detail="Distinct faculty" icon={<UserRound />} tone="green" />
      </div>

      <Card>
        <div className="toolbar">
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
          <div className="toolbar-actions">
            <Badge tone="neutral">{visible.length} slots</Badge>
            {(classFilter || teacherFilter) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setClassFilter("");
                  setTeacherFilter("");
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </div>

        <CardHeader
          title="Weekly schedule"
          description="Times are local campus time. Click a slot to edit it."
        />

        {loading ? (
          <SkeletonRows rows={6} />
        ) : visible.length ? (
          <div className="overflow-x-auto px-4 pb-4">
            <div className="grid min-w-[1120px] grid-cols-7 gap-2.5">
              {DAYS.map((day) => (
                <div key={day} className="min-h-[270px] rounded-lg border border-slate-200 bg-slate-50/60">
                  <div className="border-b border-slate-200 bg-white px-2.5 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {day}
                  </div>
                  <div className="space-y-2 p-2">
                    {byDay[day].map((entry) => (
                      <div
                        key={entry.id}
                        className="group rounded-md border border-slate-200 bg-white p-2.5 shadow-sm transition hover:border-slate-300"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[9px] font-bold uppercase tracking-wide text-blue-700">
                            {entry.subjectCode}
                          </span>
                          <div className="flex opacity-0 transition group-hover:opacity-100">
                            <button
                              className="icon-btn h-5 w-5"
                              title="Edit slot"
                              onClick={() => openEdit(entry)}
                            >
                              <Pencil className="h-2.5 w-2.5" />
                            </button>
                            <button
                              className="icon-btn h-5 w-5 text-red-600 hover:bg-red-50"
                              title="Remove slot"
                              onClick={() => setDeleteEntry(entry)}
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        </div>
                        <p className="mt-0.5 text-[11px] font-semibold leading-snug text-slate-800">
                          {entry.subjectName}
                        </p>
                        <div className="mt-1.5 space-y-1 text-[9.5px] text-slate-500">
                          <div className="flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" />
                            {formatTime(entry.startTime)}–{formatTime(entry.endTime)}
                          </div>
                          <div className="flex items-center gap-1">
                            <UserRound className="h-2.5 w-2.5" />
                            {entry.teacherName || "Unassigned"}
                          </div>
                          <div className="flex items-center gap-1">
                            <MapPin className="h-2.5 w-2.5" />
                            {entry.room || "No room"}
                          </div>
                          <div className="pt-0.5 font-medium text-slate-400">
                            {entry.classCode}
                          </div>
                        </div>
                      </div>
                    ))}
                    {!byDay[day].length && (
                      <div className="rounded border border-dashed border-slate-200 px-2 py-4 text-center text-[9.5px] text-slate-400">
                        No classes
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<CalendarDays />}
            title={classFilter || teacherFilter ? "No slots in this view" : "No timetable yet"}
            message={
              classFilter || teacherFilter
                ? "Clear the filters or add a slot for this selection."
                : "Add weekly slots so students and teachers can see the class schedule."
            }
            action={
              classes.length && subjects.length ? (
                <Button onClick={openCreate} size="sm" icon={<Plus className="h-3.5 w-3.5" />}>
                  Add slot
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === "edit" ? "Edit timetable slot" : "Add timetable slot"}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} loading={saving}>
              {modal?.mode === "edit" ? "Save changes" : "Add slot"}
            </Button>
          </>
        }
      >
        <div className="stack">
          {formError && <ErrorAlert message={formError} />}
          <div className="form-grid">
            <Select label="Class" value={form.classId} onChange={(event) => onClassChange(event.target.value)} required>
              <option value="">Select a class</option>
              {classes.map((klass) => (
                <option key={klass.id} value={klass.id}>{klass.code} — {klass.name}</option>
              ))}
            </Select>
            <Select label="Subject" value={form.subjectId} onChange={(event) => onSubjectChange(event.target.value)} required>
              <option value="">Select a subject</option>
              {formSubjects.map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
              ))}
            </Select>
            <Select label="Day" value={form.day} onChange={(event) => update("day", event.target.value)}>
              {DAYS.map((day) => (
                <option key={day} value={day}>{day}</option>
              ))}
            </Select>
            <Input
              label="Room"
              value={form.room}
              onChange={(event) => update("room", event.target.value)}
              placeholder="e.g. Lab 2"
            />
            <Input
              label="Start time"
              type="time"
              value={form.startTime}
              onChange={(event) => update("startTime", event.target.value)}
              required
            />
            <Input
              label="End time"
              type="time"
              value={form.endTime}
              onChange={(event) => update("endTime", event.target.value)}
              required
            />
          </div>
          {selectedSubject && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[10.5px] text-slate-600">
              Teacher: <strong className="text-slate-800">{selectedSubject.teacherName || "Unassigned"}</strong>
              {selectedSubject.room ? ` · Default room: ${selectedSubject.room}` : ""}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteEntry)}
        onClose={() => setDeleteEntry(null)}
        title="Remove timetable slot"
        description={
          deleteEntry
            ? `${deleteEntry.subjectCode} · ${deleteEntry.day} ${formatTime(deleteEntry.startTime)}–${formatTime(deleteEntry.endTime)}`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteEntry(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove} loading={deleting} icon={<Trash2 className="h-4 w-4" />}>
              Remove
            </Button>
          </>
        }
      >
        <Notice tone="warn">
          Removing this slot does not affect lectures that were already held from it.
        </Notice>
      </Modal>
    </>
  );
}
