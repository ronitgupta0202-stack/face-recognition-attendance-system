"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Search, Users } from "lucide-react";
import { useApi, useDebouncedValue } from "@/lib/hooks";
import type { Paginated, StudentItem } from "@/lib/types";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  PageHeader,
  Pagination,
  Select,
  SkeletonRows,
  StatCard,
  StatusBadge,
  TableWrap,
} from "@/components/ui";

interface TeacherStudentsResponse extends Paginated<StudentItem> {
  classes: Array<{ id: string; name: string; code: string }>;
}

export default function TeacherStudentsPage() {
  const [page, setPage] = useState(1);
  const [classId, setClassId] = useState("");
  const [status, setStatus] = useState("active");
  const [q, setQ] = useState("");
  const search = useDebouncedValue(q);

  useEffect(() => setPage(1), [classId, status, search]);

  const params = new URLSearchParams({ page: String(page), limit: "25", status });
  if (classId) params.set("classId", classId);
  if (search) params.set("q", search);
  const { data, loading, error } = useApi<TeacherStudentsResponse>(
    `/teacher/students?${params.toString()}`
  );

  const classes = data?.classes || [];
  const items = data?.items || [];
  const connected = items.filter((student) => student.hasAccount).length;
  const faceReady = items.filter((student) => student.hasFace).length;

  return (
    <>
      <PageHeader
        eyebrow="Classroom"
        title="My students"
        description="Read-only rosters for the classes you teach. Ask an administrator to update student records."
        actions={
          <Link href="/teacher/shortage" className="btn btn-secondary btn-md">
            <AlertTriangle className="h-3.5 w-3.5" />
            Shortage report
          </Link>
        }
      />

      {error && <ErrorAlert message={error} />}

      <div className="stat-grid mb-4" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        <StatCard label="Students shown" value={items.length} detail={`${data?.total ?? 0} matching in total`} icon={<Users />} tone="navy" />
        <StatCard label="Connected accounts" value={connected} detail="On this page" icon={<Users />} tone="blue" />
        <StatCard label="Face registered" value={faceReady} detail="Ready for recognition" icon={<Users />} tone="green" />
      </div>

      <Card>
        <div className="toolbar">
          <div className="field" style={{ flexBasis: 250, maxWidth: 330 }}>
            <label className="label" htmlFor="teacher-student-search">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="teacher-student-search"
                className="input pl-8"
                placeholder="Name, roll number, or email"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
          </div>
          <Select label="Class" value={classId} onChange={(event) => setClassId(event.target.value)}>
            <option value="">All my classes</option>
            {classes.map((klass) => (
              <option key={klass.id} value={klass.id}>{klass.code} — {klass.name}</option>
            ))}
          </Select>
          <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
          <div className="toolbar-actions">
            <Badge tone="neutral">{data?.total ?? 0} students</Badge>
          </div>
        </div>

        <CardHeader
          title="Class roster"
          description="Face readiness indicates whether the student can be recognized in a live session."
        />

        {loading ? (
          <SkeletonRows rows={8} />
        ) : items.length ? (
          <>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Roll no.</th>
                    <th>Student</th>
                    <th>Class</th>
                    <th>Semester</th>
                    <th>Account</th>
                    <th>Face</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((student) => (
                    <tr key={student.id}>
                      <td className="font-mono text-[10.5px]">{student.studentId}</td>
                      <td>
                        <div className="table-primary">{student.studentName}</div>
                        <div className="table-secondary">
                          {student.email}
                          {student.phone ? ` · ${student.phone}` : ""}
                        </div>
                      </td>
                      <td>
                        <div className="table-primary">{student.classCode || "—"}</div>
                        <div className="table-secondary">{student.className}</div>
                      </td>
                      <td>{student.semester || "—"}</td>
                      <td>
                        <Badge tone={student.hasAccount ? "good" : "neutral"}>
                          {student.hasAccount ? "Connected" : "Not set up"}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={student.hasFace ? "good" : "warn"}>
                          {student.hasFace ? `${student.faceImageCount || 1} view(s)` : "Pending"}
                        </Badge>
                      </td>
                      <td>
                        <StatusBadge status={student.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <Pagination page={data!.page} pages={data!.pages} total={data!.total} onChange={setPage} />
          </>
        ) : (
          <EmptyState
            icon={<Users />}
            title="No students in this view"
            message={
              search || classId
                ? "Try a different search or class."
                : "Students appear here when an administrator assigns them to your classes."
            }
          />
        )}
      </Card>

      <div className="mt-4 rounded-lg border border-slate-200 bg-white px-4 py-3 text-[10px] leading-relaxed text-slate-500">
        <strong className="text-slate-700">Privacy:</strong> rosters are limited to classes connected to your
        assigned subjects. Student contact details are shown for classroom communication only.
      </div>
    </>
  );
}
