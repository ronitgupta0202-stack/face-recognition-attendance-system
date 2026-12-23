"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BarChart3, CalendarCheck2, Download, Search, Users } from "lucide-react";
import { ApiError, csvName, downloadFile, formatDate, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassReport, MetaResponse } from "@/lib/types";
import { useToast } from "@/components/providers";
import { MiniBars } from "@/components/Charts";
import {
  Badge,
  Button,
  Card,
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

export default function TeacherReportsPage() {
  const toast = useToast();
  const metaApi = useApi<MetaResponse>("/meta");
  const subjects = useMemo(() => metaApi.data?.subjects || [], [metaApi.data?.subjects]);
  const [subjectId, setSubjectId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [q, setQ] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!subjectId && subjects.length) setSubjectId(subjects[0].id);
  }, [subjects, subjectId]);

  const params = new URLSearchParams();
  if (subjectId) params.set("subjectId", subjectId);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);
  const suffix = params.toString();

  const { data, loading, error } = useApi<{ report: ClassReport }>(
    subjectId ? `/teacher/reports/attendance?${suffix}` : null
  );
  const report = data?.report;
  const selectedSubject = subjects.find((subject) => subject.id === subjectId);

  const rows = (report?.students || []).filter((row) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return (
      row.studentName.toLowerCase().includes(needle) ||
      row.studentId.toLowerCase().includes(needle) ||
      (row.email || "").toLowerCase().includes(needle)
    );
  });

  const exportReport = async () => {
    if (!subjectId) return;
    setExporting(true);
    try {
      await downloadFile(
        `/teacher/reports/export?${suffix}`,
        csvName(`${selectedSubject?.code || "subject"}-attendance`)
      );
      toast.success("CSV report downloaded");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to export the report");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Class insights"
        title="Subject reports"
        description="Student attendance for one assigned subject. Only completed lectures are included."
        actions={
          <Button
            variant="secondary"
            onClick={exportReport}
            loading={exporting}
            disabled={!subjectId}
            icon={<Download className="h-3.5 w-3.5" />}
          >
            Export CSV
          </Button>
        }
      />

      {metaApi.error && <ErrorAlert message={metaApi.error} />}

      <Card className="mb-4">
        <div className="toolbar">
          <Select
            label="Subject"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            style={{ minWidth: 260 }}
          >
            {!subjects.length && <option value="">No assigned subjects</option>}
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.code} — {subject.name} ({subject.classCode || "class"})
              </option>
            ))}
          </Select>
          <Input label="From" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input label="To" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          <div className="toolbar-actions">
            {(dateFrom || dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                Clear dates
              </Button>
            )}
            {report && <Badge tone="info">{report.conducted} sessions counted</Badge>}
          </div>
        </div>
      </Card>

      {!subjects.length ? (
        <Card>
          <EmptyState
            icon={<BarChart3 />}
            title="No subject assigned"
            message="Ask an administrator to assign at least one subject to your faculty account."
          />
        </Card>
      ) : loading ? (
        <Card>
          <SkeletonRows rows={8} />
        </Card>
      ) : error ? (
        <ErrorAlert message={error} />
      ) : report ? (
        <>
          <div className="stat-grid mb-4">
            <StatCard label="Students" value={report.studentCount} detail="Active roster" icon={<Users />} tone="navy" />
            <StatCard label="Sessions held" value={report.conducted} detail="Completed in scope" icon={<CalendarCheck2 />} tone="blue" />
            <StatCard
              label="Average attendance"
              value={`${report.averagePercentage.toFixed(1)}%`}
              detail={`Threshold ${report.threshold}%`}
              icon={<BarChart3 />}
              tone={report.averagePercentage >= report.threshold ? "green" : "red"}
            />
            <StatCard
              label="Shortage"
              value={report.shortageCount}
              detail="Students below threshold"
              icon={<AlertTriangle />}
              tone={report.shortageCount ? "red" : "green"}
            />
          </div>

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <h3 className="text-[12px] font-semibold text-slate-800">
                  {selectedSubject?.code} — {selectedSubject?.name}
                </h3>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {report.classCode} · {report.className}
                  {dateFrom || dateTo
                    ? ` · ${dateFrom ? formatDate(dateFrom) : "Start"} to ${dateTo ? formatDate(dateTo) : "Today"}`
                    : " · All completed sessions"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input h-8 w-52 pl-8 text-[11px]"
                    placeholder="Search student"
                    value={q}
                    onChange={(event) => setQ(event.target.value)}
                  />
                </div>
                <Link href="/teacher/shortage" className="btn btn-secondary btn-sm">
                  Shortage list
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
                icon={<Users />}
                title={q ? "No matching students" : "No completed sessions"}
                message={
                  q
                    ? "Try a different name, roll number, or email."
                    : "Complete a lecture for this subject to populate the report."
                }
              />
            )}
          </Card>

          {!report.conducted && (
            <div className="mt-4">
              <Notice tone="info">
                No completed lectures in this range. Attendance percentages will populate after you complete
                a session for this subject.
              </Notice>
            </div>
          )}
        </>
      ) : (
        <Card>
          <EmptyState
            icon={<BarChart3 />}
            title="Select a subject"
            message="Choose one of your assigned subjects to view its attendance report."
          />
        </Card>
      )}
    </>
  );
}
