"use client";

import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  GraduationCap,
  School,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatTime } from "@/lib/api";
import type { AuditItem, SessionItem, TrendPoint } from "@/lib/types";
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

interface AdminDashboard {
  overview: {
    totals: { students: number; teachers: number; classes: number; subjects: number };
    today: {
      date: string;
      sessions: number;
      activeSessions: number;
      present: number;
      total: number;
      percentage: number;
    };
    threshold: number;
    trend: TrendPoint[];
    recentSessions: SessionItem[];
  };
  shortageCount: number;
  classPerformance: Array<{
    id: string;
    name: string;
    code: string;
    studentCount: number;
    conducted: number;
    averagePercentage: number;
    shortageCount: number;
  }>;
  todaySessions: SessionItem[];
  recentAudit: AuditItem[];
}

function actionLabel(action: string) {
  return action.replaceAll("_", " ").replaceAll(".", " · ");
}

export default function AdminOverviewPage() {
  const { data, loading, error } = useApi<AdminDashboard>("/admin/dashboard");

  const overview = data?.overview;
  const totals = overview?.totals;
  const today = overview?.today;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Institution overview"
        description="A live view of your academic setup, today's attendance activity, and the records that need attention."
        actions={
          <>
            <Link href="/admin/timetable" className="btn btn-secondary btn-md">
              <CalendarDays className="h-3.5 w-3.5" />
              Timetable
            </Link>
            <Link href="/admin/reports" className="btn btn-primary btn-md">
              <ClipboardList className="h-3.5 w-3.5" />
              Attendance reports
            </Link>
          </>
        }
      />

      {error && <ErrorAlert message={error} />}

      {loading || !data || !overview || !totals || !today ? (
        <div className="card">
          <SkeletonRows rows={8} />
        </div>
      ) : (
        <div className="stack">
          <div className="stat-grid">
            <StatCard
              label="Active students"
              value={totals.students}
              detail="Across all classes"
              icon={<Users />}
              tone="navy"
            />
            <StatCard
              label="Faculty"
              value={totals.teachers}
              detail="Active teacher accounts"
              icon={<GraduationCap />}
              tone="blue"
            />
            <StatCard
              label="Classes"
              value={totals.classes}
              detail={`${totals.subjects} subjects configured`}
              icon={<School />}
              tone="green"
            />
            <StatCard
              label="Shortage alerts"
              value={data.shortageCount}
              detail="Students below the attendance threshold"
              icon={<TriangleAlert />}
              tone="amber"
            />
          </div>

          <div className="split-layout">
            <Card>
              <CardHeader
                title="Attendance trend"
                description="Present vs. total attendance records over the last seven days."
                action={
                  <Badge tone="neutral" dot>
                    {overview.threshold}% required
                  </Badge>
                }
              />
              <div className="card-body pt-2">
                <TrendChart data={overview.trend} threshold={overview.threshold} />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Today"
                description={formatDate(today.date)}
                action={<Badge tone={today.activeSessions ? "good" : "neutral"} dot>{today.activeSessions ? "Live" : "No live class"}</Badge>}
              />
              <div className="card-body">
                <AttendanceRing value={today.percentage} threshold={overview.threshold} label="Today" />
                <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-3">
                    <p className="text-[17px] font-bold tabular-nums text-slate-800">{today.present}</p>
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Present</p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-3">
                    <p className="text-[17px] font-bold tabular-nums text-slate-800">
                      {Math.max(0, today.total - today.present)}
                    </p>
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Absent</p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-3">
                    <p className="text-[17px] font-bold tabular-nums text-slate-800">{today.sessions}</p>
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">Lectures</p>
                  </div>
                </div>
                <Link href="/admin/sessions" className="mt-4 flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
                  View all sessions <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </Card>
          </div>

          <div className="split-layout">
            <Card>
              <CardHeader
                title="Class performance"
                description="Average attendance and shortage counts per class."
                action={
                  <Link href="/admin/reports" className="card-link">
                    Full report <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th>Students</th>
                      <th>Lectures</th>
                      <th>Average</th>
                      <th>Shortage</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.classPerformance.length ? (
                      data.classPerformance.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="table-primary">{item.name}</div>
                            <div className="table-secondary">{item.code}</div>
                          </td>
                          <td className="num">{item.studentCount}</td>
                          <td className="num">{item.conducted}</td>
                          <td className="num">
                            <div className="flex items-center gap-2">
                              <span className="w-9 font-semibold text-slate-700">{item.averagePercentage}%</span>
                              <span className="progress-track w-16">
                                <span
                                  style={{
                                    width: `${Math.min(100, item.averagePercentage)}%`,
                                    background: item.averagePercentage >= overview.threshold ? "#157f5b" : "#b42318",
                                  }}
                                />
                              </span>
                            </div>
                          </td>
                          <td>
                            {item.shortageCount ? (
                              <Badge tone="bad">{item.shortageCount}</Badge>
                            ) : (
                              <Badge tone="good">None</Badge>
                            )}
                          </td>
                          <td className="text-right">
                            <Link
                              href={`/admin/reports?classId=${item.id}`}
                              className="text-[10px] font-semibold text-[#1f5aa6] hover:underline"
                            >
                              Open
                            </Link>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6}>
                          <EmptyState
                            icon={<School />}
                            title="No classes configured"
                            message="Create a class and assign subjects to begin tracking attendance."
                            action={
                              <Link href="/admin/classes" className="btn btn-primary btn-sm">
                                Add a class
                              </Link>
                            }
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </TableWrap>
            </Card>

            <Card>
              <CardHeader
                title="Recent activity"
                description="Latest changes recorded in the audit trail."
                action={
                  <Link href="/admin/audit" className="card-link">
                    Audit log <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              <div className="card-body">
                {data.recentAudit.length ? (
                  <div className="stack-sm">
                    {data.recentAudit.slice(0, 7).map((entry, index) => (
                      <div className="flex items-start gap-2.5" key={`${entry.action}-${entry.timestamp}-${index}`}>
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11.5px] font-semibold capitalize text-slate-700">
                            {actionLabel(entry.action)}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {entry.actorName || "System"} · {formatDateTime(entry.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState title="No activity yet" message="Administrative changes will appear here." />
                )}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Today's lectures"
              description={`${today.sessions} lecture${today.sessions === 1 ? "" : "s"} scheduled for ${formatDate(today.date)}.`}
              action={
                <Link href="/admin/sessions" className="btn btn-secondary btn-sm">
                  All sessions
                </Link>
              }
            />
            {data.todaySessions.length ? (
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Class</th>
                      <th>Subject</th>
                      <th>Faculty</th>
                      <th>Attendance</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.todaySessions.map((session) => (
                      <tr key={session.id}>
                        <td className="num">
                          <div className="table-primary">{formatTime(session.startTime)}</div>
                          <div className="table-secondary">to {formatTime(session.endTime)}</div>
                        </td>
                        <td>
                          <div className="table-primary">{session.className}</div>
                          <div className="table-secondary">{session.classCode}</div>
                        </td>
                        <td>
                          <div className="table-primary">{session.subjectCode}</div>
                          <div className="table-secondary">{session.subjectName}</div>
                        </td>
                        <td>{session.teacherName}</td>
                        <td className="num">
                          <span className="font-semibold text-slate-700">{session.presentCount}</span>
                          <span className="text-slate-400"> / {session.totalStudents}</span>
                        </td>
                        <td>
                          <StatusBadge status={session.status} />
                        </td>
                        <td className="text-right">
                          <Link
                            href={`/admin/sessions/${session.id}`}
                            className="text-[10px] font-semibold text-[#1f5aa6] hover:underline"
                          >
                            Details
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <EmptyState
                icon={<CalendarDays />}
                title="No lectures scheduled today"
                message="Today has no lecture sessions yet. You can create a session for a completed class from the sessions page."
                action={
                  <Link href="/admin/sessions" className="btn btn-secondary btn-sm">
                    <BookOpen className="h-3.5 w-3.5" />
                    Open sessions
                  </Link>
                }
              />
            )}
          </Card>
        </div>
      )}
    </>
  );
}
