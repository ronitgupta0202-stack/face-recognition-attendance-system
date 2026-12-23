"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  MapPin,
  Radio,
  XCircle,
} from "lucide-react";
import { formatDate, formatTime, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { StudentDashboard } from "@/lib/types";
import { useAuth } from "@/components/providers";
import { AttendanceRing, MiniBars } from "@/components/Charts";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  Notice,
  PageHeader,
  SkeletonRows,
  StatCard,
  StatusBadge,
  TableWrap,
} from "@/components/ui";

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const { data, loading, error } = useApi<StudentDashboard>("/student/dashboard");

  if (loading) {
    return (
      <>
        <PageHeader eyebrow="Student portal" title="My attendance" />
        <Card>
          <SkeletonRows rows={8} />
        </Card>
      </>
    );
  }

  if (error || !data) {
    return (
      <>
        <PageHeader eyebrow="Student portal" title="My attendance" />
        <ErrorAlert message={error || "Unable to load your dashboard"} />
      </>
    );
  }

  const firstName = (user?.name || data.student.studentName || "Student").split(" ")[0];
  const summary = data.summary;
  const activeSession = data.todaySessions.find((session) => session.status === "active");
  const shortageSubjects = summary.shortageSubjects || summary.subjects?.filter((item) => item.isShortage) || [];

  return (
    <>
      <PageHeader
        eyebrow={`${data.day} · ${data.class.code || "Class"}`}
        title={`Welcome, ${firstName}`}
        description={`${data.class.name || "Your class"} · Roll number ${data.student.studentId}`}
        actions={
          <Link href="/student/attendance" className="btn btn-primary btn-md">
            <CalendarCheck2 className="h-4 w-4" />
            Attendance details
          </Link>
        }
      />

      {shortageSubjects.length > 0 && (
        <div className="mb-4">
          <Notice tone="warn">
            <span className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                You are below the {summary.threshold}% attendance threshold in{" "}
                <strong>{shortageSubjects.map((subject) => subject.subjectCode).join(", ")}</strong>.
                {summary.requiredConsecutive > 0
                  ? ` Attending the next ${summary.requiredConsecutive} consecutive lecture${
                      summary.requiredConsecutive === 1 ? "" : "s"
                    } can bring your overall attendance back to the threshold.`
                  : " Please speak with your faculty advisor."}
              </span>
            </span>
          </Notice>
        </div>
      )}

      {activeSession && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-600 text-white">
            <Radio className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-blue-700">Lecture in progress</p>
            <p className="mt-0.5 text-[12px] font-semibold text-slate-900">
              {activeSession.subjectCode} — {activeSession.subjectName}
            </p>
            <p className="text-[10px] text-slate-600">
              {formatTime(activeSession.startTime)}–{formatTime(activeSession.endTime)} ·{" "}
              {activeSession.room || "Classroom"}
            </p>
          </div>
          <Badge tone="info">Attendance being marked</Badge>
        </div>
      )}

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_320px]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-[12px] font-semibold text-slate-800">Attendance health</h2>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Across all completed lectures in your class
              </p>
            </div>
            <Badge tone={summary.isShortage ? "bad" : "good"}>
              {summary.isShortage ? "Below threshold" : "On track"}
            </Badge>
          </div>
          <div className="grid gap-4 px-4 py-4 sm:grid-cols-[170px_minmax(0,1fr)] sm:items-center">
            <div className="flex justify-center">
              <AttendanceRing
                value={summary.percentage}
                threshold={summary.threshold}
                label="overall"
              />
            </div>
            <div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md border border-slate-200 px-2.5 py-2 text-center">
                  <p className="text-[16px] font-bold text-slate-800">{summary.attended}</p>
                  <p className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-400">Attended</p>
                </div>
                <div className="rounded-md border border-slate-200 px-2.5 py-2 text-center">
                  <p className="text-[16px] font-bold text-slate-800">{summary.absent}</p>
                  <p className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-400">Absent</p>
                </div>
                <div className="rounded-md border border-slate-200 px-2.5 py-2 text-center">
                  <p className="text-[16px] font-bold text-slate-800">{summary.conducted}</p>
                  <p className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-400">Held</p>
                </div>
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-slate-500">
                {summary.isShortage
                  ? summary.requiredConsecutive > 0
                    ? `Attend ${summary.requiredConsecutive} more consecutive lecture${
                        summary.requiredConsecutive === 1 ? "" : "s"
                      } to reach ${summary.threshold}%.`
                    : "Your current attendance cannot recover to the threshold through consecutive attendance alone."
                  : `You are currently above the required ${summary.threshold}% threshold.`}
              </p>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Today" description={data.day} />
          <div className="grid grid-cols-2 gap-2 px-4 pb-4">
            <div className="rounded-md border border-slate-200 px-3 py-3">
              <p className="text-[20px] font-bold leading-none text-slate-800">
                {data.todayTimetable.length}
              </p>
              <p className="mt-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                Scheduled
              </p>
            </div>
            <div className="rounded-md border border-slate-200 px-3 py-3">
              <p className="text-[20px] font-bold leading-none text-slate-800">
                {data.todaySessions.length}
              </p>
              <p className="mt-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                Sessions
              </p>
            </div>
            <div className="col-span-2">
              <Link href="/student/timetable" className="btn btn-secondary btn-sm w-full justify-center">
                <CalendarDays className="h-3.5 w-3.5" /> Full timetable
              </Link>
            </div>
          </div>
        </Card>
      </div>

      <div className="stat-grid mb-4">
        <StatCard
          label="Subjects"
          value={data.subjects.length}
          detail="In your class"
          icon={<BookOpen />}
          tone="navy"
        />
        <StatCard
          label="Present"
          value={summary.attended}
          detail={`${summary.conducted} completed lectures`}
          icon={<CheckCircle2 />}
          tone="green"
        />
        <StatCard
          label="Absent"
          value={summary.absent}
          detail="Recorded absences"
          icon={<XCircle />}
          tone="red"
        />
        <StatCard
          label="Shortage subjects"
          value={shortageSubjects.length}
          detail="Below threshold"
          icon={<AlertTriangle />}
          tone={shortageSubjects.length ? "amber" : "green"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Today's classes"
            description="Your scheduled periods for today."
            action={
              <Link href="/student/timetable" className="text-[10px] font-semibold text-blue-700">
                View week
              </Link>
            }
          />
          {data.todayTimetable.length ? (
            <div className="divide-y divide-slate-100">
              {data.todayTimetable.map((slot) => (
                <div key={slot.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="w-14 shrink-0 text-[10px] font-semibold text-slate-600">
                    {formatTime(slot.startTime)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold text-slate-800">{slot.subjectName}</p>
                    <p className="truncate text-[9.5px] text-slate-500">
                      {slot.teacherName || "Faculty"} · {slot.room || "No room"}
                    </p>
                  </div>
                  <span className="text-[9px] text-slate-400">{formatTime(slot.endTime)}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<CalendarDays />}
              title="No classes today"
              message="Enjoy the break, or check your full weekly timetable."
            />
          )}
        </Card>

        <Card>
          <CardHeader
            title="Subject breakdown"
            description="Attendance by subject."
            action={
              <Link href="/student/attendance" className="text-[10px] font-semibold text-blue-700">
                Details
              </Link>
            }
          />
          {summary.subjects?.length ? (
            <div className="divide-y divide-slate-100">
              {summary.subjects.map((subject) => (
                <div key={subject.subjectId} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10.5px] font-semibold text-slate-800">
                      {subject.subjectCode} — {subject.subjectName}
                    </p>
                    <div className="mt-1">
                      <MiniBars
                        attended={subject.attended}
                        conducted={subject.conducted}
                        threshold={summary.threshold}
                      />
                    </div>
                  </div>
                  <Badge tone={percentTone(subject.percentage, summary.threshold)}>
                    {subject.percentage.toFixed(0)}%
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<BookOpen />}
              title="No attendance history"
              message="Subjects appear after your class has completed lectures."
            />
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Recent attendance"
          description="Your last recorded lectures."
          action={
            <Link href="/student/attendance" className="text-[10px] font-semibold text-blue-700">
              Full history <ArrowUpRight className="inline h-3 w-3" />
            </Link>
          }
        />
        {data.recentRecords.length ? (
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Subject</th>
                  <th>Time</th>
                  <th>Status</th>
                  <th>Method</th>
                </tr>
              </thead>
              <tbody>
                {data.recentRecords.map((record) => (
                  <tr key={record.id}>
                    <td className="whitespace-nowrap">{formatDate(record.date)}</td>
                    <td>
                      <div className="table-primary">{record.subjectName || "—"}</div>
                      <div className="table-secondary">{record.subjectCode || ""}</div>
                    </td>
                    <td className="text-[10px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatTime(record.startTime)}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={record.status} />
                    </td>
                    <td className="text-[9.5px] capitalize text-slate-500">
                      {record.method ? record.method.replace(/_/g, " ") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <EmptyState
            icon={<CalendarCheck2 />}
            title="No attendance records yet"
            message="Records appear after your faculty completes a lecture."
          />
        )}
      </Card>

      <div className="mt-4 flex items-center gap-2 text-[9.5px] text-slate-400">
        <MapPin className="h-3 w-3" />
        Attendance is calculated from completed lectures only. Active and cancelled sessions are excluded.
      </div>
    </>
  );
}
