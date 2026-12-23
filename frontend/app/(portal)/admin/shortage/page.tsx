"use client";

import { useState } from "react";
import { AlertTriangle, CalendarCheck2, Download, Search, TrendingUp, Users } from "lucide-react";
import { ApiError, csvName, downloadFile, formatDate, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassItem, ShortageRow, SubjectItem } from "@/lib/types";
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

export default function AdminShortagePage() {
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

  const params = new URLSearchParams();
  if (classId) params.set("classId", classId);
  if (subjectId) params.set("subjectId", subjectId);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);
  const suffix = params.toString();

  const { data, loading, error } = useApi<{ items: ShortageRow[]; total: number }>(
    `/admin/reports/shortage${suffix ? `?${suffix}` : ""}`
  );
  const allItems = data?.items || [];
  const items = allItems.filter((row) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return (
      row.studentName.toLowerCase().includes(needle) ||
      row.studentId.toLowerCase().includes(needle) ||
      (row.className || "").toLowerCase().includes(needle) ||
      (row.classCode || "").toLowerCase().includes(needle)
    );
  });

  const filterSubjects = classId
    ? subjects.filter((subject) => subject.classId === classId)
    : subjects;

  const affectedClasses = new Set(allItems.map((row) => row.classId)).size;
  const average =
    allItems.length
      ? allItems.reduce((sum, row) => sum + row.percentage, 0) / allItems.length
      : 0;
  const recoverable = allItems.filter((row) => row.canRecover).length;
  const filtered = Boolean(classId || subjectId || dateFrom || dateTo || q);

  const onClassChange = (value: string) => {
    setClassId(value);
    if (subjectId) {
      const belongs = subjects.some((subject) => subject.id === subjectId && subject.classId === value);
      if (value && !belongs) setSubjectId("");
    }
  };

  const exportReport = async () => {
    setExporting(true);
    try {
      const query = new URLSearchParams();
      if (classId) query.set("classId", classId);
      if (subjectId) query.set("subjectId", subjectId);
      if (dateFrom) query.set("dateFrom", dateFrom);
      if (dateTo) query.set("dateTo", dateTo);
      await downloadFile(
        `/admin/reports/export?${query.toString()}`,
        csvName("attendance-shortage-context")
      );
      toast.success("Full attendance CSV downloaded");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to export the report");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Intervention"
        title="Shortage register"
        description="Students below the attendance threshold, with the number of consecutive lectures needed to recover."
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
            {filtered && (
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
                Clear
              </Button>
            )}
            <Badge tone={allItems.length ? "bad" : "good"}>{allItems.length} at risk</Badge>
          </div>
        </div>
      </Card>

      <div className="stat-grid mb-4">
        <StatCard
          label="Shortage students"
          value={allItems.length}
          detail="Below the configured threshold"
          icon={<AlertTriangle />}
          tone={allItems.length ? "red" : "green"}
        />
        <StatCard label="Classes affected" value={affectedClasses} detail="Across the current view" icon={<Users />} tone="amber" />
        <StatCard
          label="Average attendance"
          value={`${average.toFixed(1)}%`}
          detail="Of shortage students"
          icon={<TrendingUp />}
          tone="blue"
        />
        <StatCard
          label="Recoverable"
          value={recoverable}
          detail="Can still reach threshold"
          icon={<CalendarCheck2 />}
          tone="green"
        />
      </div>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-[12px] font-semibold text-slate-800">Students requiring follow-up</h3>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Calculations include completed sessions only
              {dateFrom || dateTo
                ? ` · ${dateFrom ? formatDate(dateFrom) : "Start"} to ${dateTo ? formatDate(dateTo) : "Today"}`
                : ""}
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              className="input h-8 w-56 pl-8 text-[11px]"
              placeholder="Search student or class"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={7} />
        ) : items.length ? (
          <TableWrap>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Class</th>
                  <th>Attended / held</th>
                  <th>Attendance</th>
                  <th>Threshold</th>
                  <th>Needs</th>
                  <th>Outlook</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={`${row.classId}-${row.studentRecordId}`}>
                    <td>
                      <div className="table-primary">{row.studentName}</div>
                      <div className="table-secondary">
                        {row.studentId}
                        {row.email ? ` · ${row.email}` : ""}
                      </div>
                    </td>
                    <td>
                      <div className="table-primary">{row.classCode || "—"}</div>
                      <div className="table-secondary">{row.className}</div>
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
                    <td className="text-[10.5px]">
                      {row.requiredConsecutive > 0 ? (
                        <span className="font-semibold text-slate-700">
                          {row.requiredConsecutive} consecutive
                        </span>
                      ) : (
                        "—"
                      )}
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
            title={filtered ? "No students match this view" : "No attendance shortage"}
            message={
              filtered
                ? "Try clearing the filters or widening the date range."
                : "Every student in scope is currently at or above the attendance threshold."
            }
          />
        )}
      </Card>

      <div className="mt-4">
        <Notice tone="info">
          The “needs” figure assumes the student attends that many consecutive future lectures. The full CSV
          export includes students who are not in shortage so it can be used for complete record-keeping.
        </Notice>
      </div>
    </>
  );
}
