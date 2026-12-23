"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck2, Download, Search, TrendingUp } from "lucide-react";
import { ApiError, csvName, downloadFile, formatDate, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassReport, MetaResponse, ReportRow } from "@/lib/types";
import { useToast } from "@/components/providers";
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

interface TeacherShortageResponse {
  items: ReportRow[];
  report: ClassReport;
}

export default function TeacherShortagePage() {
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

  const { data, loading, error } = useApi<TeacherShortageResponse>(
    subjectId ? `/teacher/reports/shortage?${params.toString()}` : null
  );
  const report = data?.report;
  const selectedSubject = subjects.find((subject) => subject.id === subjectId);

  const items = useMemo(() => {
    const rows = data?.items || [];
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.studentName.toLowerCase().includes(needle) ||
        row.studentId.toLowerCase().includes(needle) ||
        (row.email || "").toLowerCase().includes(needle)
    );
  }, [data?.items, q]);

  const average =
    data?.items.length
      ? data.items.reduce((sum, row) => sum + row.percentage, 0) / data.items.length
      : 0;
  const recoverable = (data?.items || []).filter((row) => row.canRecover).length;

  const exportReport = async () => {
    if (!subjectId) return;
    setExporting(true);
    try {
      await downloadFile(
        `/teacher/reports/export?${params.toString()}`,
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
        eyebrow="Student support"
        title="Shortage list"
        description="Students below the attendance threshold in the selected subject, with the consecutive lectures needed to recover."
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
            <Badge tone={data?.items.length ? "bad" : "good"}>{data?.items.length ?? 0} at risk</Badge>
          </div>
        </div>
      </Card>

      {!subjects.length ? (
        <Card>
          <EmptyState
            icon={<AlertTriangle />}
            title="No subject assigned"
            message="Ask an administrator to assign subjects to your faculty account."
          />
        </Card>
      ) : loading ? (
        <Card>
          <SkeletonRows rows={7} />
        </Card>
      ) : error ? (
        <ErrorAlert message={error} />
      ) : report ? (
        <>
          <div className="stat-grid mb-4">
            <StatCard
              label="At risk"
              value={data?.items.length ?? 0}
              detail="Below threshold"
              icon={<AlertTriangle />}
              tone={data?.items.length ? "red" : "green"}
            />
            <StatCard label="Average attendance" value={`${average.toFixed(1)}%`} detail="Of shortage students" icon={<TrendingUp />} tone="blue" />
            <StatCard label="Recoverable" value={recoverable} detail="Can still reach threshold" icon={<CalendarCheck2 />} tone="green" />
            <StatCard label="Sessions held" value={report.conducted} detail={`Threshold ${report.threshold}%`} icon={<CalendarCheck2 />} tone="navy" />
          </div>

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <h3 className="text-[12px] font-semibold text-slate-800">Students needing support</h3>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {selectedSubject?.code} · {report.classCode}
                  {dateFrom || dateTo
                    ? ` · ${dateFrom ? formatDate(dateFrom) : "Start"} to ${dateTo ? formatDate(dateTo) : "Today"}`
                    : " · All completed sessions"}
                </p>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  className="input h-8 w-52 pl-8 text-[11px]"
                  placeholder="Search student"
                  value={q}
                  onChange={(event) => setQ(event.target.value)}
                />
              </div>
            </div>

            {items.length ? (
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Roll no.</th>
                      <th>Student</th>
                      <th>Attended / held</th>
                      <th>Attendance</th>
                      <th>Threshold</th>
                      <th>Needs</th>
                      <th>Outlook</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((row) => (
                      <tr key={row.studentRecordId}>
                        <td className="font-mono text-[10.5px]">{row.studentId}</td>
                        <td>
                          <div className="table-primary">{row.studentName}</div>
                          <div className="table-secondary">{row.email || "No email"}</div>
                        </td>
                        <td className="text-[11px]">
                          {row.attended} / {row.conducted}
                          <span className="ml-1 text-slate-400">({row.absent} absent)</span>
                        </td>
                        <td>
                          <Badge tone={percentTone(row.percentage, row.threshold)}>
                            {row.percentage.toFixed(1)}%
                          </Badge>
                        </td>
                        <td className="text-[10.5px] text-slate-500">{row.threshold}%</td>
                        <td className="text-[10.5px] font-semibold text-slate-700">
                          {row.requiredConsecutive > 0 ? `${row.requiredConsecutive} consecutive` : "—"}
                        </td>
                        <td>
                          <Badge tone={row.canRecover ? "warn" : "bad"}>
                            {row.canRecover ? "Recoverable" : "Needs review"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <EmptyState
                icon={<AlertTriangle />}
                title={q ? "No matching students" : "No attendance shortage"}
                message={
                  q
                    ? "Try a different name or roll number."
                    : "Every student in this subject is currently at or above the attendance threshold."
                }
              />
            )}
          </Card>

          <div className="mt-4">
            <Notice tone="info">
              The required count assumes the student attends that many consecutive future lectures. The CSV
              export includes the full subject roster so you retain complete records.
            </Notice>
          </div>
        </>
      ) : (
        <Card>
          <EmptyState
            icon={<AlertTriangle />}
            title="Select a subject"
            message="Choose an assigned subject to see its shortage list."
          />
        </Card>
      )}
    </>
  );
}
