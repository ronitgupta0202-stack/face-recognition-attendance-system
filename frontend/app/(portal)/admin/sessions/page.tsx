"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  PlayCircle,
  Trash2,
  UserRound,
  Users,
  XCircle,
} from "lucide-react";
import { api, ApiError, formatDate, formatDateTime, formatTime, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassItem, Paginated, SessionDetail, SessionItem, SubjectItem, UserItem } from "@/lib/types";
import { useToast } from "@/components/providers";
import { AttendanceRing } from "@/components/Charts";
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
  Pagination,
  Select,
  SkeletonRows,
  StatusBadge,
  TableWrap,
  Textarea,
} from "@/components/ui";

interface SessionForm {
  classId: string;
  subjectId: string;
  date: string;
  startTime: string;
  endTime: string;
  topic: string;
  room: string;
}

function localToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function emptyForm(): SessionForm {
  return {
    classId: "",
    subjectId: "",
    date: localToday(),
    startTime: "09:00",
    endTime: "10:00",
    topic: "",
    room: "",
  };
}

export default function AdminSessionsPage() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [classFilter, setClassFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (classFilter) params.set("classId", classFilter);
  if (subjectFilter) params.set("subjectId", subjectFilter);
  if (teacherFilter) params.set("teacherId", teacherFilter);
  if (statusFilter) params.set("status", statusFilter);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);
  const suffix = params.toString();

  const { data, loading, error, reload } = useApi<Paginated<SessionItem>>(`/admin/sessions?${suffix}`);
  const classesApi = useApi<{ items: ClassItem[] }>("/admin/classes");
  const subjectsApi = useApi<{ items: SubjectItem[] }>("/admin/subjects");
  const teachersApi = useApi<Paginated<UserItem>>("/admin/users?role=teacher&status=active&limit=100");

  const classes = classesApi.data?.items || [];
  const subjects = subjectsApi.data?.items || [];
  const teachers = teachersApi.data?.items || [];

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<SessionForm>(emptyForm);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<string | null>(null);
  const detailApi = useApi<SessionDetail>(detailId ? `/admin/sessions/${detailId}` : null);

  const [completeTarget, setCompleteTarget] = useState<SessionItem | null>(null);
  const [completeNote, setCompleteNote] = useState("");
  const [completing, setCompleting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<SessionItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SessionItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => setPage(1), [classFilter, subjectFilter, teacherFilter, statusFilter, dateFrom, dateTo]);

  const filterSubjects = classFilter
    ? subjects.filter((subject) => subject.classId === classFilter)
    : subjects;

  const formSubjects = subjects.filter(
    (subject) => subject.classId === form.classId && subject.status === "active"
  );
  const selectedSubject = subjects.find((subject) => subject.id === form.subjectId);

  const openCreate = () => {
    const klass = classes.find((item) => item.id === classFilter) || classes[0];
    const subject = subjects.find(
      (item) => item.classId === klass?.id && item.status === "active"
    );
    setForm({
      ...emptyForm(),
      classId: klass?.id || "",
      subjectId: subject?.id || "",
      room: subject?.room || "",
    });
    setFormError(null);
    setCreateOpen(true);
  };

  const update = (key: keyof SessionForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onFormClassChange = (classId: string) => {
    const subject = subjects.find(
      (item) => item.classId === classId && item.status === "active"
    );
    setForm((current) => ({
      ...current,
      classId,
      subjectId: subject?.id || "",
      room: subject?.room || "",
    }));
  };

  const onFormSubjectChange = (subjectId: string) => {
    const subject = subjects.find((item) => item.id === subjectId);
    setForm((current) => ({ ...current, subjectId, room: subject?.room || current.room }));
  };

  const createSession = async () => {
    setCreating(true);
    setFormError(null);
    try {
      const response = await api.post<{ session: SessionItem }>("/admin/sessions", {
        classId: form.classId,
        subjectId: form.subjectId,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        topic: form.topic.trim() || null,
        room: form.room.trim() || null,
      });
      setCreateOpen(false);
      await reload();
      toast.success("Session started. The full roster is pre-marked absent.");
      setDetailId(response.session.id);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to start the session");
    } finally {
      setCreating(false);
    }
  };

  const complete = async () => {
    if (!completeTarget) return;
    setCompleting(true);
    try {
      await api.patch(`/admin/sessions/${completeTarget.id}`, {
        action: "complete",
        reason: completeNote.trim() || undefined,
      });
      setCompleteTarget(null);
      setCompleteNote("");
      await reload();
      if (detailId === completeTarget.id) await detailApi.reload();
      toast.success("Session completed and attendance totals updated");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to complete the session");
    } finally {
      setCompleting(false);
    }
  };

  const cancel = async () => {
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      toast.error("A cancellation reason is required");
      return;
    }
    setCancelling(true);
    try {
      await api.patch(`/admin/sessions/${cancelTarget.id}`, {
        action: "cancel",
        reason: cancelReason.trim(),
      });
      setCancelTarget(null);
      setCancelReason("");
      await reload();
      if (detailId === cancelTarget.id) await detailApi.reload();
      toast.success("Session cancelled");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to cancel the session");
    } finally {
      setCancelling(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/sessions/${deleteTarget.id}`);
      if (detailId === deleteTarget.id) setDetailId(null);
      setDeleteTarget(null);
      await reload();
      toast.success("Session deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to delete the session");
    } finally {
      setDeleting(false);
    }
  };

  const detail = detailApi.data;
  const filtered = Boolean(classFilter || subjectFilter || teacherFilter || statusFilter || dateFrom || dateTo);

  return (
    <>
      <PageHeader
        eyebrow="Attendance operations"
        title="Lecture sessions"
        description="Every session starts with the full roster marked absent. Teachers mark attendance live and close the session when the lecture ends."
        actions={
          <Button onClick={openCreate} icon={<PlayCircle className="h-3.5 w-3.5" />} disabled={!classes.length || !subjects.length}>
            Start session
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}

      <Card>
        <div className="toolbar">
          <Select
            label="Class"
            value={classFilter}
            onChange={(event) => {
              setClassFilter(event.target.value);
              setSubjectFilter("");
            }}
          >
            <option value="">All classes</option>
            {classes.map((klass) => (
              <option key={klass.id} value={klass.id}>{klass.code} — {klass.name}</option>
            ))}
          </Select>
          <Select label="Subject" value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}>
            <option value="">All subjects</option>
            {filterSubjects.map((subject) => (
              <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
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
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Input label="From" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input label="To" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          <div className="toolbar-actions">
            <Badge tone="neutral">{data?.total ?? 0} sessions</Badge>
            {filtered && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setClassFilter("");
                  setSubjectFilter("");
                  setTeacherFilter("");
                  setStatusFilter("");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        <CardHeader
          title="Session register"
          description="Completed sessions count toward attendance reports. Cancelled sessions do not."
        />

        {loading ? (
          <SkeletonRows rows={7} />
        ) : data?.items.length ? (
          <>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date & time</th>
                    <th>Subject</th>
                    <th>Class</th>
                    <th>Teacher</th>
                    <th>Attendance</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((session) => (
                    <tr key={session.id}>
                      <td>
                        <div className="table-primary">{formatDate(session.date)}</div>
                        <div className="table-secondary">
                          {formatTime(session.startTime)}–{formatTime(session.endTime)}
                          {session.room ? ` · ${session.room}` : ""}
                        </div>
                      </td>
                      <td>
                        <div className="table-primary">{session.subjectName}</div>
                        <div className="table-secondary">
                          {session.subjectCode}
                          {session.topic ? ` · ${session.topic}` : ""}
                        </div>
                      </td>
                      <td>
                        <div className="table-primary">{session.classCode}</div>
                        <div className="table-secondary">{session.className}</div>
                      </td>
                      <td>{session.teacherName || "—"}</td>
                      <td>
                        {session.status === "cancelled" ? (
                          <span className="text-[10px] text-slate-400">Not counted</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-slate-800">
                              {session.presentCount}/{session.totalStudents}
                            </span>
                            <Badge tone={percentTone(session.attendancePercentage)}>
                              {session.attendancePercentage.toFixed(0)}%
                            </Badge>
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={session.status} />
                      </td>
                      <td>
                        <div className="table-actions">
                          <button className="icon-btn" title="View session" onClick={() => setDetailId(session.id)}>
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {session.status === "active" && (
                            <>
                              <button
                                className="icon-btn text-emerald-600 hover:bg-emerald-50"
                                title="Complete session"
                                onClick={() => {
                                  setCompleteNote("");
                                  setCompleteTarget(session);
                                }}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                className="icon-btn text-amber-600 hover:bg-amber-50"
                                title="Cancel session"
                                onClick={() => {
                                  setCancelReason("");
                                  setCancelTarget(session);
                                }}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          {session.status !== "completed" && (
                            <button
                              className="icon-btn text-red-600 hover:bg-red-50"
                              title="Delete session"
                              onClick={() => setDeleteTarget(session)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
            icon={<CalendarDays />}
            title={filtered ? "No sessions in this view" : "No lecture sessions yet"}
            message={
              filtered
                ? "Adjust the filters or widen the date range."
                : "Start a session to create the roster and begin marking attendance."
            }
            action={
              classes.length && subjects.length ? (
                <Button onClick={openCreate} size="sm" icon={<PlayCircle className="h-3.5 w-3.5" />}>
                  Start session
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Start lecture session"
        description="The full active roster is pre-marked absent. Attendance can then be marked from the teacher live session."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button onClick={createSession} loading={creating} icon={<PlayCircle className="h-4 w-4" />}>
              Start session
            </Button>
          </>
        }
      >
        <div className="stack">
          {formError && <ErrorAlert message={formError} />}
          <div className="form-grid">
            <Select label="Class" value={form.classId} onChange={(event) => onFormClassChange(event.target.value)} required>
              <option value="">Select a class</option>
              {classes.map((klass) => (
                <option key={klass.id} value={klass.id}>{klass.code} — {klass.name}</option>
              ))}
            </Select>
            <Select label="Subject" value={form.subjectId} onChange={(event) => onFormSubjectChange(event.target.value)} required>
              <option value="">Select a subject</option>
              {formSubjects.map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
              ))}
            </Select>
            <Input
              label="Date"
              type="date"
              value={form.date}
              max={localToday()}
              onChange={(event) => update("date", event.target.value)}
              required
            />
            <Input
              label="Room"
              value={form.room}
              onChange={(event) => update("room", event.target.value)}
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
            </div>
          )}
          <Textarea
            label="Topic"
            value={form.topic}
            onChange={(event) => update("topic", event.target.value)}
            rows={2}
            placeholder="Optional lecture topic"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title="Session detail"
        description={detail ? `${detail.session.subjectCode} · ${formatDate(detail.session.date)}` : undefined}
        size="lg"
        footer={
          detail ? (
            <>
              {detail.session.status === "active" && (
                <>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setCancelReason("");
                      setCancelTarget(detail.session);
                    }}
                    icon={<XCircle className="h-4 w-4" />}
                  >
                    Cancel session
                  </Button>
                  <Button
                    onClick={() => {
                      setCompleteNote("");
                      setCompleteTarget(detail.session);
                    }}
                    icon={<CheckCircle2 className="h-4 w-4" />}
                  >
                    Complete session
                  </Button>
                </>
              )}
              {detail.session.status !== "completed" && (
                <Button
                  variant="danger"
                  onClick={() => setDeleteTarget(detail.session)}
                  icon={<Trash2 className="h-4 w-4" />}
                >
                  Delete
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {detailApi.loading ? (
          <SkeletonRows rows={5} />
        ) : detailApi.error ? (
          <ErrorAlert message={detailApi.error} />
        ) : detail ? (
          <div className="stack">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={detail.session.status} />
                  <span className="text-[10px] text-slate-500">
                    {detail.session.totalStudents} students on roster
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[10.5px] text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3 w-3" />
                    {formatTime(detail.session.startTime)}–{formatTime(detail.session.endTime)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <UserRound className="h-3 w-3" />
                    {detail.session.teacherName}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3 w-3" />
                    {detail.session.room || "No room"}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="h-3 w-3" />
                    {detail.session.classCode} · {detail.session.className}
                  </span>
                </div>
              </div>
              {detail.session.status !== "cancelled" && (
                <AttendanceRing value={detail.stats.percentage} size={96} label="present" />
              )}
            </div>

            {detail.session.topic && (
              <p className="text-[11px] text-slate-600">
                <span className="font-semibold text-slate-700">Topic:</span> {detail.session.topic}
              </p>
            )}
            {detail.session.cancelReason && (
              <Notice tone="warn">Cancellation reason: {detail.session.cancelReason}</Notice>
            )}

            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Roll no.</th>
                    <th>Student</th>
                    <th>Status</th>
                    <th>Method</th>
                    <th>Marked at</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.records.map((record) => (
                    <tr key={record.id}>
                      <td className="font-mono text-[10.5px]">{record.rollNo}</td>
                      <td className="table-primary">{record.studentName}</td>
                      <td>
                        <StatusBadge status={record.status} />
                      </td>
                      <td className="text-[10px] capitalize text-slate-500">
                        {record.method ? record.method.replace(/_/g, " ") : "—"}
                      </td>
                      <td className="text-[10px] text-slate-500">
                        {record.markedAt ? formatDateTime(record.markedAt) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>

            <p className="text-[9.5px] text-slate-400">
              Attendance corrections are audited. Completed sessions are part of attendance history and
              cannot be deleted.
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        title="Complete session"
        description={
          completeTarget
            ? `${completeTarget.subjectCode} · ${formatDate(completeTarget.date)}`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCompleteTarget(null)} disabled={completing}>
              Keep active
            </Button>
            <Button onClick={complete} loading={completing} icon={<CheckCircle2 className="h-4 w-4" />}>
              Complete
            </Button>
          </>
        }
      >
        <div className="stack">
          <Notice tone="info">
            The final present and absent totals will be frozen into this session and included in reports.
          </Notice>
          <Textarea
            label="Closing note"
            value={completeNote}
            onChange={(event) => setCompleteNote(event.target.value)}
            rows={2}
            placeholder="Optional note for the audit log"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel session"
        description={
          cancelTarget ? `${cancelTarget.subjectCode} · ${formatDate(cancelTarget.date)}` : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)} disabled={cancelling}>
              Keep active
            </Button>
            <Button variant="danger" onClick={cancel} loading={cancelling} icon={<XCircle className="h-4 w-4" />}>
              Cancel session
            </Button>
          </>
        }
      >
        <div className="stack">
          <Notice tone="warn">
            Cancelled sessions are excluded from attendance reports. This action is recorded in the audit
            log.
          </Notice>
          <Textarea
            label="Reason"
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            rows={2}
            required
            placeholder="State why the lecture did not take place"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete session"
        description={
          deleteTarget ? `${deleteTarget.subjectCode} · ${formatDate(deleteTarget.date)}` : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove} loading={deleting} icon={<Trash2 className="h-4 w-4" />}>
              Delete
            </Button>
          </>
        }
      >
        <Notice tone="warn">
          This removes the session and its attendance records. Completed sessions cannot be deleted.
        </Notice>
      </Modal>
    </>
  );
}
