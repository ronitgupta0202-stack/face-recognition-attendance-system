"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CalendarCheck2,
  Download,
  GraduationCap,
  Search,
  Users,
} from "lucide-react";
import { ApiError, csvName, downloadFile, formatDate, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassItem, ClassReport, SubjectItem } from "@/lib/types";
import { useToast } from "@/components/providers";
import { MiniBars } from "@/components/Charts";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  Input,
  Notice,
  PageHeader,
  Select,
  SkeletonRows,
  StatCard,
  TableWrap,
} from "@/components/ui";

interface ClassSummary {
  classId: string;
  className?: string | null;
  classCode?: string | null;
  threshold: number;
  conducted: number;
  studentCount: number;
  shortageCount: number;
  averagePercentage: number;
}

export default function AdminReportsPage() {
  const toast = useToast();
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [q, setQ] = useState("");
  const [exporting, setExporting] = useState(false);

  const classesApi = useApi<{ items: ClassItem[] }>("/admin/classes");
  const subjectsApi = useApi<{ items: SubjectItem[] }>("/admin/subjects");
  const classes = classesApi.data?.items || [];
  const subjects = subjectsApi.data?.items || [];

  const common = new URLSearchParams();
  if (subjectId) common.set("subjectId", subjectId);
  if (dateFrom) common.set("dateFrom", dateFrom);
  if (dateTo) common.set("dateTo", dateTo);
  const commonQuery = common.toString();
  const detailParams = new URLSearchParams(common);
  if (classId) detailParams.set("classId", classId);
  const detailQuery = detailParams.toString();

  const overviewApi = useApi<{ classes: ClassSummary[] }>(
    `/admin/reports/attendance${commonQuery ? `?${commonQuery}` : ""}`
  );
  const detailApi = useApi<{ report: ClassReport }>(
    classId ? `/admin/reports/attendance?${detailQuery}` : null
  );

  const summaries = overviewApi.data?.classes || [];
  const report = detailApi.data?.report;

  const filterSubjects = classId
    ? subjects.filter((subject) => subject.classId === classId)
    : subjects;

  const loading = overviewApi.loading || classesApi.loading || subjectsApi.loading || detailApi.loading;
  const error = overviewApi.error || classesApi.error || subjectsApi.error || detailApi.error;

  const totalClasses = summaries.length;
  const totalStudents = summaries.reduce((sum, item) => sum + item.studentCount, 0);
  const totalSessions = summaries.reduce((sum, item) => sum + item.conducted, 0);
  const totalShortage = summaries.reduce((sum, item) => sum + item.shortageCount, 0);

  const rows = (report?.students || []).filter((row) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return (
      row.studentName.toLowerCase().includes(needle) ||
      row.studentId.toLowerCase().includes(needle) ||
      (row.email || "").toLowerCase().includes(needle)
    );
  });

  const activeClass = classes.find((klass) => klass.id === classId);
  const activeSubject = subjects.find((subject) => subject.id === subjectId);

  const exportReport = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams(common);
      if (classId) params.set("classId", classId);
      await downloadFile(
        `/admin/reports/export?${params.toString()}`,
        csvName(classId ? "class-attendance" : "attendance-report")
      );
      toast.success("CSV report downloaded");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to export the report");
    } finally {
      setExporting(false);
    }
  };

  const onClassChange = (value: string) => {
    setClassId(value);
    setQ("");
    if (subjectId) {
      const belongs = subjects.some((subject) => subject.id === subjectId && subject.classId === value);
      if (value && !belongs) setSubjectId("");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Insights"
        title="Attendance reports"
        description="Only completed lecture sessions count toward percentages. Each student is measured against the institution threshold."
        actions={
          <Button
            variant="secondary"
            onClick={exportReport}
            loading={exporting}
            icon={<Download className="h-3.5 w-3.5" />}
          >
            Export CSV
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}

      <Card className="mb-4">
        <div className="toolbar">
          <Select label="Class" value={classId} onChange={(event) => onClassChange(event.target.value)}>
            <option value="">All classes</option>
            {classes.map((klass) => (
              <option key={klass.id} value={klass.id}>{klass.code} — {klass.name}</option>
            ))}
          </Select>
          <Select label="Subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
            <option value="">All subjects</option>
            {filterSubjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.code} — {subject.name}{!classId ? ` (${subject.classCode || "class"})` : ""}
              </option>
            ))}
          </Select>
          <Input label="From" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input label="To" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          <div className="toolbar-actions">
            {(classId || subjectId || dateFrom || dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setClassId("");
                  setSubjectId("");
                  setDateFrom("");
                  setDateTo("");
                  setQ("");
                }}
              >
                Reset filters
              </Button>
            )}
            <Badge tone="info">{report ? `${report.conducted} sessions counted` : `${totalSessions} sessions counted`}</Badge>
          </div>
        </div>
      </Card>

      {loading && !report && !summaries.length ? (
        <Card>
          <SkeletonRows rows={7} />
        </Card>
      ) : classId ? (
        <>
          <div className="stat-grid mb-4">
            <StatCard
              label="Students"
              value={report?.studentCount ?? 0}
              detail="Active roster"
              icon={<Users />}
              tone="navy"
            />
            <StatCard
              label="Sessions held"
              value={report?.conducted ?? 0}
              detail="Completed lectures in scope"
              icon={<CalendarCheck2 />}
              tone="blue"
            />
            <StatCard
              label="Average attendance"
              value={`${(report?.averagePercentage ?? 0).toFixed(1)}%`}
              detail={`Threshold ${report?.threshold ?? 75}%`}
              icon={<BarChart3 />}
              tone={(report?.averagePercentage || 0) >= (report?.threshold || 75) ? "green" : "red"}
            />
            <StatCard
              label="Shortage"
              value={report?.shortageCount ?? 0}
              detail="Students below threshold"
              icon={<AlertTriangle />}
              tone={report?.shortageCount ? "red" : "green"}
            />
          </div>

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <h3 className="text-[12px] font-semibold text-slate-800">
                  {activeClass ? `${activeClass.code} — ${activeClass.name}` : "Class report"}
                </h3>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {activeSubject ? `${activeSubject.code} — ${activeSubject.name}` : "All subjects"}
                  {dateFrom || dateTo
                    ? ` · ${dateFrom ? formatDate(dateFrom) : "Start"} to ${dateTo ? formatDate(dateTo) : "Today"}`
                    : " · All completed sessions"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input h-8 w-56 pl-8 text-[11px]"
                    placeholder="Search student"
                    value={q}
                    onChange={(event) => setQ(event.target.value)}
                  />
                </div>
                <Link href="/admin/shortage" className="btn btn-secondary btn-sm">
                  Shortage report <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {rows.length ? (
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Roll no.</th>
                      <th>Student</th>
                      <th>Attendance</th>
                      <th>Percentage</th>
                      <th>Status</th>
                      <th>To recover</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.studentRecordId}>
                        <td className="font-mono text-[10.5px]">{row.studentId}</td>
                        <td>
                          <div className="table-primary">{row.studentName}</div>
                          <div className="table-secondary">{row.email || "No email"}</div>
                        </td>
                        <td style={{ minWidth: 160 }}>
                          <MiniBars
                            attended={row.attended}
                            conducted={row.conducted}
                            threshold={row.threshold}
                          />
                        </td>
                        <td>
                          <Badge tone={percentTone(row.percentage, row.threshold)}>
                            {row.percentage.toFixed(1)}%
                          </Badge>
                        </td>
                        <td>
                          <Badge tone={row.isShortage ? "bad" : "good"}>
                            {row.isShortage ? "Shortage" : "On track"}
                          </Badge>
                        </td>
                        <td className="text-[10px] text-slate-600">
                          {row.isShortage
                            ? row.canRecover
                              ? `${row.requiredConsecutive} consecutive`
                              : "Needs review"
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <EmptyState
                icon={<GraduationCap />}
                title={q ? "No matching students" : "No completed sessions in this range"}
                message={
                  q
                    ? "Try a different name, roll number, or email."
                    : "Complete a lecture session or widen the date range to calculate attendance."
                }
              />
            )}
          </Card>
        </>
      ) : (
        <>
          <div className="stat-grid mb-4">
            <StatCard label="Classes" value={totalClasses} detail="Included in this report" icon={<GraduationCap />} tone="navy" />
            <StatCard label="Students" value={totalStudents} detail="Active rosters" icon={<Users />} tone="blue" />
            <StatCard label="Sessions held" value={totalSessions} detail="Completed in scope" icon={<CalendarCheck2 />} tone="green" />
            <StatCard label="Shortage alerts" value={totalShortage} detail="Across all classes" icon={<AlertTriangle />} tone={totalShortage ? "red" : "green"} />
          </div>

          <Card>
            <CardHeader
              title="Class overview"
              description="Select a class to inspect individual students or open the shortage register."
            />
            {summaries.length ? (
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th>Students</th>
                      <th>Sessions held</th>
                      <th>Average attendance</th>
                      <th>Shortage</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {summaries.map((summary) => (
                      <tr key={summary.classId}>
                        <td>
                          <div className="table-primary">{summary.classCode}</div>
                          <div className="table-secondary">{summary.className}</div>
                        </td>
                        <td>{summary.studentCount}</td>
                        <td>{summary.conducted}</td>
                        <td>
                          <Badge tone={percentTone(summary.averagePercentage, summary.threshold)}>
                            {summary.averagePercentage.toFixed(1)}%
                          </Badge>
                        </td>
                        <td>
                          {summary.shortageCount ? (
                            <Badge tone="bad">{summary.shortageCount} students</Badge>
                          ) : (
                            <Badge tone="good">None</Badge>
                          )}
                        </td>
                        <td>
                          <Button size="sm" variant="secondary" onClick={() => setClassId(summary.classId)}>
                            Open report
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <EmptyState
                icon={<BarChart3 />}
                title="No completed sessions"
                message="Attendance reports populate after lecture sessions are completed."
              />
            )}
          </Card>

          {!summaries.length && (
            <div className="mt-4">
              <Notice tone="info">
                Start and complete a lecture session first. Active and cancelled sessions are intentionally
                excluded from all report percentages.
              </Notice>
            </div>
          )}
        </>
      )}
    </>
  );
}
