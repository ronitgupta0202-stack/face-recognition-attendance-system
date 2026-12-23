"use client";

import { useState } from "react";
import { BookOpen, CalendarCheck2, CheckCircle2, Clock, XCircle } from "lucide-react";
import { formatDate, formatDateTime, formatTime, percentTone } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { AttendanceRecord, AttendanceSummary, SubjectItem } from "@/lib/types";
import { AttendanceRing, MiniBars } from "@/components/Charts";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  Notice,
  PageHeader,
  Select,
  SkeletonRows,
  StatCard,
  StatusBadge,
  TableWrap,
} from "@/components/ui";

interface StudentAttendanceResponse {
  summary: AttendanceSummary;
  records: AttendanceRecord[];
  subjects: SubjectItem[];
}

export default function StudentAttendancePage() {
  const [subjectId, setSubjectId] = useState("");
  const [status, setStatus] = useState("");

  const { data, loading, error } = useApi<StudentAttendanceResponse>(
    `/student/attendance${subjectId ? `?subjectId=${subjectId}` : ""}`
  );
  const summary = data?.summary;
  const selectedSubject = data?.subjects.find((subject) => subject.id === subjectId);

  const records = (data?.records || []).filter(
    (record) => !status || record.status === status
  );

  return (
    <>
      <PageHeader
        eyebrow="My record"
        title="Attendance history"
        description="Every completed lecture, subject by subject. Attendance can only be changed by faculty with a recorded reason."
      />

      {error && <ErrorAlert message={error} />}

      <Card className="mb-4">
        <div className="toolbar">
          <Select label="Subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
            <option value="">All subjects</option>
            {(data?.subjects || []).map((subject) => (
              <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
            ))}
          </Select>
          <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All records</option>
            <option value="present">Present</option>
            <option value="absent">Absent</option>
          </Select>
          <div className="toolbar-actions">
            <Badge tone="neutral">{records.length} records</Badge>
          </div>
        </div>
      </Card>

      {loading ? (
        <Card>
          <SkeletonRows rows={8} />
        </Card>
      ) : summary ? (
        <>
          <div className="mb-4 grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
            <Card>
              <div className="flex flex-col items-center px-4 pb-4 pt-3">
                <AttendanceRing
                  value={summary.percentage}
                  threshold={summary.threshold}
                  label={selectedSubject ? selectedSubject.code : "overall"}
                />
                <Badge tone={summary.isShortage ? "bad" : "good"}>
                  {summary.isShortage ? "Below threshold" : "On track"}
                </Badge>
              </div>
            </Card>
            <div>
              <div className="stat-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
                <StatCard
                  label="Attended"
                  value={summary.attended}
                  detail={`of ${summary.conducted} lectures`}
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
                  label="Required"
                  value={`${summary.threshold}%`}
                  detail="Institution threshold"
                  icon={<CalendarCheck2 />}
                  tone="navy"
                />
              </div>
              <div className="mt-4">
                {summary.isShortage ? (
                  <Notice tone="warn">
                    {summary.requiredConsecutive > 0
                      ? `Attend the next ${summary.requiredConsecutive} consecutive lecture${
                          summary.requiredConsecutive === 1 ? "" : "s"
                        } to reach ${summary.threshold}%.`
                      : "Consecutive attendance alone cannot recover this percentage. Speak with your faculty advisor."}
                  </Notice>
                ) : (
                  <Notice tone="success">
                    You are above the required {summary.threshold}% attendance threshold. Keep attending
                    regularly to maintain it.
                  </Notice>
                )}
              </div>
            </div>
          </div>

          {summary.subjects && summary.subjects.length > 1 && (
            <Card className="mb-4">
              <CardHeader
                title="Subject summary"
                description="Attendance and shortage status for each subject."
              />
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>Attendance</th>
                      <th>Percentage</th>
                      <th>Status</th>
                      <th>To recover</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.subjects.map((subject) => (
                      <tr key={subject.subjectId}>
                        <td>
                          <div className="table-primary">{subject.subjectName}</div>
                          <div className="table-secondary">{subject.subjectCode}</div>
                        </td>
                        <td style={{ minWidth: 160 }}>
                          <MiniBars
                            attended={subject.attended}
                            conducted={subject.conducted}
                            threshold={summary.threshold}
                          />
                        </td>
                        <td>
                          <Badge tone={percentTone(subject.percentage, summary.threshold)}>
                            {subject.percentage.toFixed(1)}%
                          </Badge>
                        </td>
                        <td>
                          <Badge tone={subject.isShortage ? "bad" : "good"}>
                            {subject.isShortage ? "Shortage" : "On track"}
                          </Badge>
                        </td>
                        <td className="text-[10px] text-slate-600">
                          {subject.isShortage
                            ? `${subject.requiredConsecutive} consecutive`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            </Card>
          )}

          <Card>
            <CardHeader
              title={selectedSubject ? `${selectedSubject.code} — ${selectedSubject.name}` : "Lecture records"}
              description="Newest completed lectures first."
            />
            {records.length ? (
              <TableWrap>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Subject</th>
                      <th>Time</th>
                      <th>Status</th>
                      <th>Method</th>
                      <th>Marked at</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((record) => (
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
                        <td className="text-[9.5px] text-slate-500">
                          {record.markedAt ? formatDateTime(record.markedAt) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <EmptyState
                icon={<BookOpen />}
                title="No records in this view"
                message={
                  status || subjectId
                    ? "Try clearing the filters or selecting another subject."
                    : "Attendance records appear after your faculty completes a lecture."
                }
              />
            )}
          </Card>
        </>
      ) : (
        <Card>
          <EmptyState
            icon={<BookOpen />}
            title="No attendance data"
            message="Your attendance summary will appear after lectures are completed."
          />
        </Card>
      )}
    </>
  );
}
