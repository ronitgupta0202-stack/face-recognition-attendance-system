"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  Radio,
  ScanFace,
  UserCheck,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import { api, ApiError, formatDate, formatDateTime, formatTime } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { AttendanceRecord, MetaResponse, SessionDetail } from "@/lib/types";
import { useToast } from "@/components/providers";
import { AttendanceRing } from "@/components/Charts";
import { LiveCamera } from "@/components/CameraCapture";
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
  SkeletonRows,
  StatCard,
  StatusBadge,
  TableWrap,
  Textarea,
} from "@/components/ui";

interface RecognitionResult {
  match?: {
    studentRecordId: string;
    rollNo?: string | null;
    name?: string | null;
  } | null;
  distance?: number | null;
  confidence?: number | null;
  detectionConfidence?: number | null;
  status: string;
  message: string;
  markedAt?: string | null;
}

interface RecognizeResponse {
  results: RecognitionResult[];
  newlyMarked: number;
}

interface CorrectionTarget {
  record: AttendanceRecord;
  status: "present" | "absent";
}

export default function TeacherSessionPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const notify = useToast();
  const detailApi = useApi<SessionDetail>(id ? `/teacher/sessions/${id}` : null);
  const metaApi = useApi<MetaResponse>("/meta");
  const detail = detailApi.data;
  const session = detail?.session;
  const threshold = metaApi.data?.threshold ?? 75;

  const [results, setResults] = useState<RecognitionResult[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [correction, setCorrection] = useState<CorrectionTarget | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionNote, setCorrectionNote] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [closingNote, setClosingNote] = useState("");
  const [completing, setCompleting] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [search, setSearch] = useState("");

  const isActive = session?.status === "active";
  const isCompleted = session?.status === "completed";

  const records = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return detail?.records || [];
    return (detail?.records || []).filter(
      (record) =>
        record.studentName.toLowerCase().includes(needle) ||
        record.rollNo.toLowerCase().includes(needle)
    );
  }, [detail?.records, search]);

  const recognize = async (image: string) => {
    if (!id) return;
    setRecognizing(true);
    setRecognitionError(null);
    try {
      const response = await api.post<RecognizeResponse>(`/teacher/sessions/${id}/recognize`, {
        image,
      });
      setResults(response.results);
      if (response.newlyMarked > 0) {
        notify.success(
          `${response.newlyMarked} student${response.newlyMarked === 1 ? "" : "s"} marked present`
        );
        await detailApi.reload();
      } else if (!response.results.length) {
        notify.toast("No face detected in the image", "info");
      } else {
        notify.toast("No new students marked from this capture", "info");
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Face recognition failed";
      setRecognitionError(message);
      notify.error(message);
    } finally {
      setRecognizing(false);
    }
  };

  const mark = async (record: AttendanceRecord, status: "present" | "absent") => {
    if (!id || !session) return;
    if (isCompleted) {
      setCorrection({ record, status });
      setCorrectionReason("");
      setCorrectionNote("");
      setCorrectionError(null);
      return;
    }
    if (!isActive) return;
    setRowBusy(record.id);
    try {
      await api.patch(`/teacher/sessions/${id}/records/${record.id}`, { status });
      await detailApi.reload();
      notify.success(`${record.studentName} marked ${status}`);
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : "Unable to update attendance");
    } finally {
      setRowBusy(null);
    }
  };

  const saveCorrection = async () => {
    if (!id || !correction) return;
    if (!correctionReason.trim()) {
      setCorrectionError("A reason is required for changes to a completed session");
      return;
    }
    setCorrecting(true);
    setCorrectionError(null);
    try {
      await api.patch(`/teacher/sessions/${id}/records/${correction.record.id}`, {
        status: correction.status,
        reason: correctionReason.trim(),
        note: correctionNote.trim() || null,
      });
      setCorrection(null);
      await detailApi.reload();
      notify.success("Attendance corrected and recorded in the audit log");
    } catch (err) {
      setCorrectionError(err instanceof ApiError ? err.message : "Unable to correct attendance");
    } finally {
      setCorrecting(false);
    }
  };

  const complete = async () => {
    if (!id) return;
    setCompleting(true);
    try {
      await api.patch(`/teacher/sessions/${id}`, {
        action: "complete",
        reason: closingNote.trim() || undefined,
      });
      setCompleteOpen(false);
      setClosingNote("");
      setResults([]);
      await detailApi.reload();
      notify.success("Lecture completed. Attendance is now part of the report.");
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : "Unable to complete the lecture");
    } finally {
      setCompleting(false);
    }
  };

  const cancel = async () => {
    if (!id) return;
    if (!cancelReason.trim()) {
      notify.error("A cancellation reason is required");
      return;
    }
    setCancelling(true);
    try {
      await api.patch(`/teacher/sessions/${id}`, {
        action: "cancel",
        reason: cancelReason.trim(),
      });
      setCancelOpen(false);
      setCancelReason("");
      setResults([]);
      await detailApi.reload();
      notify.success("Lecture cancelled");
    } catch (err) {
      notify.error(err instanceof ApiError ? err.message : "Unable to cancel the lecture");
    } finally {
      setCancelling(false);
    }
  };

  if (detailApi.loading) {
    return (
      <>
        <PageHeader eyebrow="Lecture" title="Loading session" />
        <Card>
          <SkeletonRows rows={8} />
        </Card>
      </>
    );
  }

  if (detailApi.error || !detail || !session) {
    return (
      <>
        <PageHeader
          eyebrow="Lecture"
          title="Session unavailable"
          actions={
            <Link href="/teacher/sessions" className="btn btn-secondary btn-md">
              <ArrowLeft className="h-4 w-4" /> Back to lectures
            </Link>
          }
        />
        <ErrorAlert message={detailApi.error || "This session could not be loaded"} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={isActive ? "Live lecture" : isCompleted ? "Completed lecture" : "Cancelled lecture"}
        title={session.subjectName || "Lecture"}
        description={`${session.subjectCode} · ${session.classCode} · ${formatDate(session.date)} · ${formatTime(
          session.startTime
        )}–${formatTime(session.endTime)}`}
        actions={
          <>
            <Link href="/teacher/sessions" className="btn btn-secondary btn-md">
              <ArrowLeft className="h-4 w-4" /> Back
            </Link>
            {isActive && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCancelReason("");
                    setCancelOpen(true);
                  }}
                  icon={<XCircle className="h-4 w-4" />}
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    setClosingNote("");
                    setCompleteOpen(true);
                  }}
                  icon={<CheckCircle2 className="h-4 w-4" />}
                >
                  Complete lecture
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <StatusBadge status={session.status} />
          {isActive && (
            <Badge tone="info">
              <Radio className="h-3 w-3" /> Live
            </Badge>
          )}
        </div>
        <span className="flex items-center gap-1.5 text-[10.5px] text-slate-600">
          <Clock className="h-3 w-3" />
          {formatTime(session.startTime)}–{formatTime(session.endTime)}
        </span>
        <span className="flex items-center gap-1.5 text-[10.5px] text-slate-600">
          <MapPin className="h-3 w-3" />
          {session.room || "No room"}
        </span>
        <span className="text-[10.5px] text-slate-600">{session.totalStudents} students on roster</span>
        {session.topic && (
          <span className="text-[10.5px] text-slate-500">
            Topic: <strong className="text-slate-700">{session.topic}</strong>
          </span>
        )}
        {session.status !== "cancelled" && (
          <div className="ml-auto">
            <AttendanceRing value={detail.stats.percentage} threshold={threshold} size={92} label="present" />
          </div>
        )}
      </div>

      {session.cancelReason && (
        <div className="mb-4">
          <Notice tone="warn">Cancellation reason: {session.cancelReason}</Notice>
        </div>
      )}
      {isCompleted && (
        <div className="mb-4">
          <Notice tone="info">
            This lecture is completed. Attendance changes require a reason and are recorded in the audit log.
          </Notice>
        </div>
      )}

      <div className="stat-grid mb-4">
        <StatCard label="Roster" value={detail.stats.total} detail="Students in this class" icon={<UserCheck />} tone="navy" />
        <StatCard label="Present" value={detail.stats.present} detail="Marked present" icon={<Check />} tone="green" />
        <StatCard label="Absent" value={detail.stats.absent} detail="Not marked present" icon={<X />} tone="red" />
        <StatCard
          label="Attendance"
          value={`${detail.stats.percentage.toFixed(1)}%`}
          detail={`Threshold ${threshold}%`}
          icon={<ScanFace />}
          tone={detail.stats.percentage >= threshold ? "green" : "amber"}
        />
      </div>

      <div className={isActive ? "grid gap-4 xl:grid-cols-[380px_minmax(0,1fr)]" : ""}>
        {isActive && (
          <Card>
            <CardHeader
              title="Face recognition"
              description="Capture a clear image. Recognised students in this roster are marked present automatically."
            />
            <div className="px-4 pb-4">
              <LiveCamera onCapture={recognize} busy={recognizing} />
              {recognitionError && (
                <div className="mt-3">
                  <ErrorAlert message={recognitionError} />
                </div>
              )}
              <p className="mt-3 text-[9.5px] leading-relaxed text-slate-400">
                Every face is compared only against students on this session roster. Use manual marking
                when a face is not registered or recognition is uncertain.
              </p>
              {results.length > 0 && (
                <div className="mt-3 space-y-2">
                  <p className="label">Latest capture</p>
                  {results.map((result, index) => {
                    const marked = result.status === "marked";
                    const already = result.status === "already_marked";
                    return (
                      <div
                        key={`${result.match?.studentRecordId || "face"}-${index}`}
                        className={`rounded-md border px-2.5 py-2 ${
                          marked
                            ? "border-emerald-200 bg-emerald-50"
                            : already
                              ? "border-blue-200 bg-blue-50"
                              : "border-amber-200 bg-amber-50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[10.5px] font-semibold text-slate-800">
                              {result.match?.name || "Unrecognised face"}
                            </p>
                            <p className="text-[9px] text-slate-500">{result.message}</p>
                          </div>
                          {result.confidence != null && (
                            <Badge tone={marked ? "good" : already ? "info" : "warn"}>
                              {result.confidence.toFixed(1)}%
                            </Badge>
                          )}
                        </div>
                        {result.match?.rollNo && (
                          <p className="mt-0.5 font-mono text-[8.5px] text-slate-400">
                            {result.match.rollNo}
                            {result.distance != null ? ` · distance ${result.distance.toFixed(3)}` : ""}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        )}

        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div>
              <h3 className="text-[12px] font-semibold text-slate-800">Class roster</h3>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {isActive
                  ? "Click a student to mark attendance manually."
                  : isCompleted
                    ? "Use Correct to change a completed record. A reason is mandatory."
                    : "This lecture was cancelled; records are read-only."}
              </p>
            </div>
            <div className="relative">
              <Input
                className="h-8 w-52 text-[11px]"
                placeholder="Search student"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          {records.length ? (
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Roll no.</th>
                    <th>Student</th>
                    <th>Status</th>
                    <th>Method</th>
                    <th>Marked at</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {records.map((record) => (
                    <tr key={record.id}>
                      <td className="font-mono text-[10px]">{record.rollNo}</td>
                      <td>
                        <div className="table-primary">{record.studentName}</div>
                        {record.note && <div className="table-secondary">{record.note}</div>}
                      </td>
                      <td>
                        <StatusBadge status={record.status} />
                      </td>
                      <td className="text-[9.5px] capitalize text-slate-500">
                        {record.method ? record.method.replace(/_/g, " ") : "—"}
                      </td>
                      <td className="text-[9.5px] text-slate-500">
                        {record.markedAt ? formatDateTime(record.markedAt) : "—"}
                      </td>
                      <td>
                        {isActive && (
                          <Button
                            size="sm"
                            variant={record.status === "present" ? "ghost" : "secondary"}
                            loading={rowBusy === record.id}
                            onClick={() =>
                              mark(record, record.status === "present" ? "absent" : "present")
                            }
                            icon={
                              record.status === "present" ? (
                                <UserX className="h-3 w-3" />
                              ) : (
                                <UserCheck className="h-3 w-3" />
                              )
                            }
                          >
                            {record.status === "present" ? "Mark absent" : "Mark present"}
                          </Button>
                        )}
                        {isCompleted && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              mark(record, record.status === "present" ? "absent" : "present")
                            }
                            icon={<AlertTriangle className="h-3 w-3" />}
                          >
                            Correct
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          ) : (
            <EmptyState
              icon={<UserCheck />}
              title={search ? "No matching students" : "No roster records"}
              message={
                search
                  ? "Try a different name or roll number."
                  : "Attendance records are created automatically when the lecture starts."
              }
            />
          )}
        </Card>
      </div>

      <Modal
        open={Boolean(correction)}
        onClose={() => setCorrection(null)}
        title="Correct attendance"
        description={correction ? `${correction.record.rollNo} · ${correction.record.studentName}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCorrection(null)} disabled={correcting}>
              Cancel
            </Button>
            <Button onClick={saveCorrection} loading={correcting}>
              Save correction
            </Button>
          </>
        }
      >
        {correction && (
          <div className="stack">
            {correctionError && <ErrorAlert message={correctionError} />}
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[10.5px] text-slate-600">
              Change from <strong className="capitalize">{correction.record.status}</strong> to{" "}
              <strong className="capitalize">{correction.status}</strong>.
            </div>
            <Textarea
              label="Reason"
              value={correctionReason}
              onChange={(event) => setCorrectionReason(event.target.value)}
              rows={2}
              required
              placeholder="Required for the audit log"
            />
            <Input
              label="Note"
              value={correctionNote}
              onChange={(event) => setCorrectionNote(event.target.value)}
              placeholder="Optional supporting note"
            />
          </div>
        )}
      </Modal>

      <Modal
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title="Complete lecture"
        description={`${session.subjectName} · ${formatDate(session.date)}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCompleteOpen(false)} disabled={completing}>
              Not yet
            </Button>
            <Button onClick={complete} loading={completing} icon={<CheckCircle2 className="h-4 w-4" />}>
              Complete lecture
            </Button>
          </>
        }
      >
        <div className="stack">
          <Notice tone="info">
            The final attendance totals will be frozen and included in all reports. Corrections will still be
            possible with a mandatory reason.
          </Notice>
          <Textarea
            label="Closing note"
            value={closingNote}
            onChange={(event) => setClosingNote(event.target.value)}
            rows={2}
            placeholder="Optional note for the audit log"
          />
        </div>
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel lecture"
        description={`${session.subjectName} · ${formatDate(session.date)}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelOpen(false)} disabled={cancelling}>
              Keep active
            </Button>
            <Button variant="danger" onClick={cancel} loading={cancelling} icon={<XCircle className="h-4 w-4" />}>
              Cancel lecture
            </Button>
          </>
        }
      >
        <div className="stack">
          <Notice tone="warn">
            Cancelled lectures are excluded from attendance reports. The roster remains available in the
            lecture history.
          </Notice>
          <Textarea
            label="Reason"
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            rows={2}
            required
            placeholder="Why did this lecture not take place?"
          />
        </div>
      </Modal>
    </>
  );
}
