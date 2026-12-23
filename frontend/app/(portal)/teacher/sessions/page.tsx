"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, PlayCircle, Radio } from "lucide-react";
import { api, ApiError, formatDate, formatTime, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { MetaResponse, Paginated, SessionItem } from "@/lib/types";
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
  Pagination,
  Select,
  SkeletonRows,
  StatusBadge,
  TableWrap,
  Textarea,
} from "@/components/ui";

interface SessionForm {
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

export default function TeacherSessionsPage() {
  const toast = useToast();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [subjectFilter, setSubjectFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const metaApi = useApi<MetaResponse>("/meta");
  const subjects = metaApi.data?.subjects || [];

  useEffect(() => setPage(1), [subjectFilter, statusFilter, dateFrom, dateTo]);

  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (subjectFilter) params.set("subjectId", subjectFilter);
  if (statusFilter) params.set("status", statusFilter);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);

  const { data, loading, error } = useApi<Paginated<SessionItem>>(
    `/teacher/sessions?${params.toString()}`
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<SessionForm>({
    subjectId: "",
    date: localToday(),
    startTime: "09:00",
    endTime: "10:00",
    topic: "",
    room: "",
  });
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedSubject = subjects.find((subject) => subject.id === form.subjectId);
  const activeSession = data?.items.find((session) => session.status === "active");

  const openCreate = () => {
    const subject = subjects[0];
    setForm({
      subjectId: subject?.id || "",
      date: localToday(),
      startTime: "09:00",
      endTime: "10:00",
      topic: "",
      room: subject?.room || "",
    });
    setFormError(null);
    setCreateOpen(true);
  };

  const update = (key: keyof SessionForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onSubjectChange = (subjectId: string) => {
    const subject = subjects.find((item) => item.id === subjectId);
    setForm((current) => ({ ...current, subjectId, room: subject?.room || current.room }));
  };

  const startSession = async () => {
    if (!selectedSubject) {
      setFormError("Select one of your assigned subjects");
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const response = await api.post<{ session: SessionItem }>("/teacher/sessions", {
        classId: selectedSubject.classId,
        subjectId: form.subjectId,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        topic: form.topic.trim() || null,
        room: form.room.trim() || null,
      });
      setCreateOpen(false);
      toast.success("Lecture started. The roster is pre-marked absent.");
      router.push(`/teacher/sessions/${response.session.id}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to start the lecture");
    } finally {
      setCreating(false);
    }
  };

  const filtered = Boolean(subjectFilter || statusFilter || dateFrom || dateTo);

  return (
    <>
      <PageHeader
        eyebrow="Live classroom"
        title="My lectures"
        description="Start a lecture for one of your assigned subjects, mark attendance, and close the session when finished."
        actions={
          <Button onClick={openCreate} icon={<PlayCircle className="h-3.5 w-3.5" />} disabled={!subjects.length}>
            Start lecture
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}

      {activeSession && !statusFilter && (
        <Link
          href={`/teacher/sessions/${activeSession.id}`}
          className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 transition hover:border-blue-300"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-600 text-white">
            <Radio className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-blue-700">Active session</p>
            <p className="mt-0.5 text-[12px] font-semibold text-slate-900">
              {activeSession.subjectCode} — {activeSession.subjectName}
            </p>
            <p className="text-[10px] text-slate-600">
              {activeSession.classCode} · {formatDate(activeSession.date)} · {activeSession.presentCount}/
              {activeSession.totalStudents} present
            </p>
          </div>
          <span className="flex items-center gap-1 text-[10.5px] font-semibold text-blue-700">
            Continue <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}

      <Card>
        <div className="toolbar">
          <Select label="Subject" value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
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
                  setSubjectFilter("");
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
          title="Lecture history"
          description="Only completed lectures count toward attendance. Cancelled sessions remain in the history."
        />

        {loading ? (
          <SkeletonRows rows={8} />
        ) : data?.items.length ? (
          <>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date & time</th>
                    <th>Subject</th>
                    <th>Class</th>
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
                        <div className="table-secondary">{session.room || "No room"}</div>
                      </td>
                      <td>
                        {session.status === "cancelled" ? (
                          <span className="text-[10px] text-slate-400">Not counted</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-[10.5px] font-semibold text-slate-800">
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
                        <Link
                          href={`/teacher/sessions/${session.id}`}
                          className="btn btn-secondary btn-sm whitespace-nowrap"
                        >
                          {session.status === "active" ? (
                            <>
                              <Radio className="h-3 w-3" /> Continue
                            </>
                          ) : (
                            <>
                              Open <ArrowRight className="h-3 w-3" />
                            </>
                          )}
                        </Link>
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
            title={filtered ? "No lectures in this view" : "No lectures yet"}
            message={
              filtered
                ? "Adjust the filters or widen the date range."
                : "Start your first lecture to create a roster and begin marking attendance."
            }
            action={
              subjects.length ? (
                <Button onClick={openCreate} size="sm" icon={<PlayCircle className="h-3.5 w-3.5" />}>
                  Start lecture
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Start lecture"
        description="The class roster is created automatically and every student starts marked absent."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button onClick={startSession} loading={creating} icon={<PlayCircle className="h-4 w-4" />}>
              Start lecture
            </Button>
          </>
        }
      >
        <div className="stack">
          {formError && <ErrorAlert message={formError} />}
          <Select label="Subject" value={form.subjectId} onChange={(event) => onSubjectChange(event.target.value)} required>
            <option value="">Select a subject</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.code} — {subject.name} ({subject.classCode || "class"})
              </option>
            ))}
          </Select>
          {selectedSubject && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[10.5px] text-slate-600">
              <span className="font-semibold text-slate-800">{selectedSubject.className}</span>
              {selectedSubject.room ? ` · Default room: ${selectedSubject.room}` : ""}
            </div>
          )}
          <div className="form-grid">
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
          <Textarea
            label="Topic"
            value={form.topic}
            onChange={(event) => update("topic", event.target.value)}
            rows={2}
            placeholder="Optional lecture topic"
          />
          <Notice tone="info">
            Sessions can only be started for today or an earlier date. You can only start lectures for
            subjects assigned to you.
          </Notice>
        </div>
      </Modal>
    </>
  );
}
