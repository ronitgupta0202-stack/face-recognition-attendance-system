"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CalendarCheck2,
  GraduationCap,
  MapPin,
  PlayCircle,
  Users,
} from "lucide-react";
import { formatDate, formatTime, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { MetaResponse, TeacherDashboard } from "@/lib/types";
import { useAuth } from "@/components/providers";
import { AttendanceRing, TrendChart } from "@/components/Charts";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  PageHeader,
  SkeletonRows,
  StatCard,
  StatusBadge,
  TableWrap,
} from "@/components/ui";

export default function TeacherDashboardPage() {
  const { user } = useAuth();
  const { data, loading, error } = useApi<TeacherDashboard>("/teacher/dashboard");
  const metaApi = useApi<MetaResponse>("/meta");
  const threshold = metaApi.data?.threshold ?? 75;

  if (loading) {
    return (
      <>
        <PageHeader eyebrow="Faculty" title="Teaching overview" description="Loading your teaching workspace." />
        <Card>
          <SkeletonRows rows={8} />
        </Card>
      </>
    );
  }

  if (error || !data) {
    return (
      <>
        <PageHeader eyebrow="Faculty" title="Teaching overview" />
        <ErrorAlert message={error || "Unable to load the dashboard"} />
      </>
    );
  }

  const firstName = (user?.name || "Faculty").split(" ")[0];

  return (
    <>
      <PageHeader
        eyebrow={`${data.day} · Faculty workspace`}
        title={`Welcome, ${firstName}`}
        description="Your schedule, live classroom, and attendance health at a glance."
        actions={
          <Link href="/teacher/sessions" className="btn btn-primary btn-md">
            <PlayCircle className="h-4 w-4" />
            Manage lectures
          </Link>
        }
      />

      {data.activeSession && (
        <Link
          href={`/teacher/sessions/${data.activeSession.id}`}
          className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 transition hover:border-blue-300"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-600 text-white">
            <PlayCircle className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-blue-700">Live session in progress</p>
            <p className="mt-0.5 text-[12px] font-semibold text-slate-900">
              {data.activeSession.subjectCode} — {data.activeSession.subjectName}
            </p>
            <p className="text-[10px] text-slate-600">
              {data.activeSession.classCode} · {formatTime(data.activeSession.startTime)}–
              {formatTime(data.activeSession.endTime)} · {data.activeSession.presentCount}/
              {data.activeSession.totalStudents} present
            </p>
          </div>
          <span className="flex items-center gap-1 text-[10.5px] font-semibold text-blue-700">
            Resume session <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}

      <div className="stat-grid mb-4">
        <StatCard
          label="Students"
          value={data.stats.students}
          detail="Across your classes"
          icon={<Users />}
          tone="navy"
        />
        <StatCard
          label="Assigned subjects"
          value={data.stats.subjects}
          detail={`${data.stats.classes} classes`}
          icon={<BookOpen />}
          tone="blue"
        />
        <StatCard
          label="Lectures today"
          value={data.stats.todaySessions}
          detail={data.day}
          icon={<CalendarDays />}
          tone="amber"
        />
        <StatCard
          label="Overall attendance"
          value={`${data.stats.overallPercentage.toFixed(1)}%`}
          detail={`${data.stats.conducted} marked records`}
          icon={<GraduationCap />}
          tone={data.stats.overallPercentage >= threshold ? "green" : "red"}
        />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_300px]">
        <Card>
          <CardHeader
            title="Seven-day attendance trend"
            description="Present records across all completed lectures you taught."
          />
          <div className="px-3 pb-3">
            <TrendChart data={data.trend} threshold={threshold} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Overall health" description="All completed lectures." />
          <div className="flex flex-col items-center gap-3 px-4 pb-5 pt-1">
            <AttendanceRing
              value={data.stats.overallPercentage}
              threshold={threshold}
              label="attendance"
            />
            <div className="grid w-full grid-cols-2 gap-2">
              <div className="rounded-md border border-slate-200 px-2.5 py-2 text-center">
                <p className="text-[15px] font-bold text-slate-800">{data.stats.attended}</p>
                <p className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-400">Present</p>
              </div>
              <div className="rounded-md border border-slate-200 px-2.5 py-2 text-center">
                <p className="text-[15px] font-bold text-slate-800">
                  {Math.max(0, data.stats.conducted - data.stats.attended)}
                </p>
                <p className="text-[8.5px] font-semibold uppercase tracking-wide text-slate-400">Absent</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Today's schedule"
            description={data.day}
            action={
              <Link href="/teacher/timetable" className="text-[10px] font-semibold text-blue-700 hover:text-blue-800">
                Full timetable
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
                      {slot.classCode} · {slot.room || "No room"}
                    </p>
                  </div>
                  <Badge tone="info">{formatTime(slot.endTime)}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<CalendarDays />}
              title="No classes scheduled today"
              message="Use the timetable to review the rest of your week."
            />
          )}
        </Card>

        <Card>
          <CardHeader
            title="Assigned subjects"
            description="Only these subjects can be started as lectures."
            action={
              <Link href="/teacher/reports" className="text-[10px] font-semibold text-blue-700 hover:text-blue-800">
                Reports
              </Link>
            }
          />
          {data.assignedSubjects.length ? (
            <div className="divide-y divide-slate-100">
              {data.assignedSubjects.map((subject) => (
                <div key={subject.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-slate-800">{subject.name}</p>
                    <p className="text-[9.5px] text-slate-500">
                      {subject.code} · {subject.classCode || subject.className} · Sem {subject.semester || "—"}
                    </p>
                  </div>
                  <StatusBadge status={subject.status || "active"} />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<BookOpen />}
              title="No subjects assigned"
              message="Ask an administrator to assign subjects to your account."
            />
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Recent lectures"
          description="Latest completed sessions and their attendance."
          action={
            <Link href="/teacher/sessions" className="text-[10px] font-semibold text-blue-700 hover:text-blue-800">
              All lectures
            </Link>
          }
        />
        {data.recentSessions.length ? (
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Subject</th>
                  <th>Class</th>
                  <th>Attendance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recentSessions.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <div className="table-primary">{formatDate(session.date)}</div>
                      <div className="table-secondary">
                        {formatTime(session.startTime)}–{formatTime(session.endTime)}
                      </div>
                    </td>
                    <td>
                      <div className="table-primary">{session.subjectName}</div>
                      <div className="table-secondary">{session.subjectCode}</div>
                    </td>
                    <td>{session.classCode}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="text-[10.5px] font-semibold text-slate-800">
                          {session.presentCount}/{session.totalStudents}
                        </span>
                        <Badge tone={percentTone(session.attendancePercentage, threshold)}>
                          {session.attendancePercentage.toFixed(0)}%
                        </Badge>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={session.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <EmptyState
            icon={<CalendarCheck2 />}
            title="No completed lectures yet"
            message="Start a session and mark attendance to build your teaching history."
          />
        )}
      </Card>

      <div className="mt-4 flex items-center gap-2 text-[9.5px] text-slate-400">
        <MapPin className="h-3 w-3" />
        Campus attendance requires an active lecture session. Attendance is recorded against completed
        sessions only.
      </div>
    </>
  );
}
