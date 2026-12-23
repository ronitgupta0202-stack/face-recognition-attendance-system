"use client";

import { useEffect, useState } from "react";
import { Eye, Search, ShieldCheck } from "lucide-react";
import { formatDateTime } from "@/lib/api";
import { useApi, useDebouncedValue } from "@/lib/hooks";
import type { AuditItem, Paginated } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  SkeletonRows,
  TableWrap,
} from "@/components/ui";

function actionTone(action: string): "good" | "warn" | "bad" | "neutral" | "info" | "navy" {
  if (/(delete|deactivate|reset|cancel)/.test(action)) return "bad";
  if (/(create|complete|login)/.test(action)) return "good";
  if (/(update|correct|mark)/.test(action)) return "warn";
  return "neutral";
}

function pretty(value?: string | null) {
  return (value || "—").replace(/[._]/g, " ");
}

export default function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const search = useDebouncedValue(q);
  const [actorRole, setActorRole] = useState("");
  const [entityType, setEntityType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selected, setSelected] = useState<AuditItem | null>(null);

  useEffect(() => setPage(1), [search, actorRole, entityType, dateFrom, dateTo]);

  const params = new URLSearchParams({ page: String(page), limit: "25" });
  if (search) params.set("q", search);
  if (actorRole) params.set("actorRole", actorRole);
  if (entityType) params.set("entityType", entityType);
  if (dateFrom) params.set("dateFrom", dateFrom);
  if (dateTo) params.set("dateTo", dateTo);

  const { data, loading, error } = useApi<Paginated<AuditItem>>(`/admin/audit?${params.toString()}`);
  const filtered = Boolean(search || actorRole || entityType || dateFrom || dateTo);

  const hasDetail =
    selected &&
    (selected.before || selected.after || selected.meta || selected.reason || selected.entityId);

  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Audit log"
        description="Administrative and attendance changes are recorded with actor, timestamp, entity, and before/after values."
      />

      {error && <ErrorAlert message={error} />}

      <Card>
        <div className="toolbar">
          <div className="field" style={{ flexBasis: 250, maxWidth: 330 }}>
            <label className="label" htmlFor="audit-search">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="audit-search"
                className="input pl-8"
                placeholder="Actor, action, entity, or ID"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
          </div>
          <Select label="Actor role" value={actorRole} onChange={(event) => setActorRole(event.target.value)}>
            <option value="">All roles</option>
            <option value="admin">Admin</option>
            <option value="teacher">Teacher</option>
            <option value="student">Student</option>
            <option value="system">System</option>
          </Select>
          <Select label="Entity" value={entityType} onChange={(event) => setEntityType(event.target.value)}>
            <option value="">All entities</option>
            <option value="user">User</option>
            <option value="student">Student</option>
            <option value="class">Class</option>
            <option value="subject">Subject</option>
            <option value="timetable">Timetable</option>
            <option value="lecture_session">Lecture session</option>
            <option value="attendance_record">Attendance record</option>
            <option value="settings">Settings</option>
          </Select>
          <Input label="From" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input label="To" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          <div className="toolbar-actions">
            <Badge tone="navy">{data?.total ?? 0} events</Badge>
            {filtered && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQ("");
                  setActorRole("");
                  setEntityType("");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        <CardHeader
          title="Recorded events"
          description="Most recent events appear first. Open an event to inspect the recorded changes."
        />

        {loading ? (
          <SkeletonRows rows={8} />
        ) : data?.items.length ? (
          <>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Reason</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((log, index) => (
                    <tr key={log.id || index}>
                      <td className="whitespace-nowrap text-[10px] text-slate-500">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td>
                        <div className="table-primary">{log.actorName || "System"}</div>
                        <div className="table-secondary capitalize">{log.actorRole || "system"}</div>
                      </td>
                      <td>
                        <Badge tone={actionTone(log.action)}>{pretty(log.action)}</Badge>
                      </td>
                      <td>
                        <div className="table-primary capitalize">{pretty(log.entityType)}</div>
                        <div className="table-secondary font-mono text-[9px]">
                          {log.entityId ? `${log.entityId.slice(0, 10)}…` : "—"}
                        </div>
                      </td>
                      <td className="max-w-[220px] text-[10px] text-slate-500">
                        {log.reason || "—"}
                      </td>
                      <td>
                        <button className="icon-btn" title="View event" onClick={() => setSelected(log)}>
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
          </>
        ) : (
          <EmptyState
            icon={<ShieldCheck />}
            title={filtered ? "No matching audit events" : "No audit events yet"}
            message={
              filtered
                ? "Adjust the filters to broaden the search."
                : "Changes made by administrators, teachers, and the system will appear here."
            }
          />
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Audit event detail"
        description={selected ? formatDateTime(selected.timestamp) : undefined}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected && (
          <div className="stack">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-slate-200 px-3 py-2">
                <p className="label">Actor</p>
                <p className="mt-1 text-[11px] font-medium text-slate-800">
                  {selected.actorName || "System"}{" "}
                  <span className="font-normal capitalize text-slate-500">({selected.actorRole || "system"})</span>
                </p>
              </div>
              <div className="rounded-md border border-slate-200 px-3 py-2">
                <p className="label">Action</p>
                <p className="mt-1 text-[11px] font-medium capitalize text-slate-800">{pretty(selected.action)}</p>
              </div>
              <div className="rounded-md border border-slate-200 px-3 py-2">
                <p className="label">Entity</p>
                <p className="mt-1 text-[11px] font-medium capitalize text-slate-800">
                  {pretty(selected.entityType)}
                </p>
                <p className="mt-0.5 break-all font-mono text-[9px] text-slate-400">
                  {selected.entityId || "No entity ID"}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 px-3 py-2">
                <p className="label">Network</p>
                <p className="mt-1 font-mono text-[10px] text-slate-600">{selected.ip || "Not recorded"}</p>
              </div>
            </div>

            {selected.reason && (
              <div>
                <p className="label">Reason</p>
                <p className="mt-1 rounded-md bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  {selected.reason}
                </p>
              </div>
            )}

            {selected.before && (
              <div>
                <p className="label">Before</p>
                <pre className="max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[9px] leading-relaxed text-slate-700">
                  {JSON.stringify(selected.before, null, 2)}
                </pre>
              </div>
            )}
            {selected.after && (
              <div>
                <p className="label">After</p>
                <pre className="max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[9px] leading-relaxed text-slate-700">
                  {JSON.stringify(selected.after, null, 2)}
                </pre>
              </div>
            )}
            {selected.meta && (
              <div>
                <p className="label">Metadata</p>
                <pre className="max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[9px] leading-relaxed text-slate-700">
                  {JSON.stringify(selected.meta, null, 2)}
                </pre>
              </div>
            )}

            {!hasDetail && (
              <p className="text-[10.5px] text-slate-500">
                No additional values were recorded for this event.
              </p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
