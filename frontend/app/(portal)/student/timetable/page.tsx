"use client";

import { useMemo } from "react";
import { CalendarDays, Clock, MapPin, UserRound } from "lucide-react";
import { formatTime } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { TimetableItem } from "@/lib/types";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  PageHeader,
  SkeletonRows,
  StatCard,
} from "@/components/ui";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default function StudentTimetablePage() {
  const { data, loading, error } = useApi<{ items: TimetableItem[]; days: string[]; today: string }>(
    "/student/timetable"
  );
  const items = useMemo(() => data?.items || [], [data?.items]);
  const today = data?.today || "";

  const byDay = useMemo(() => {
    const map: Record<string, TimetableItem[]> = {};
    for (const day of DAYS) map[day] = [];
    for (const item of items) {
      if (map[item.day]) map[item.day].push(item);
    }
    for (const day of DAYS) {
      map[day].sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [items]);

  const subjects = new Set(items.map((item) => item.subjectId)).size;
  const faculty = new Set(items.map((item) => item.teacherId)).size;
  const todayCount = byDay[today]?.length || 0;

  return (
    <>
      <PageHeader
        eyebrow="Class schedule"
        title="My timetable"
        description="Your weekly class timetable. Contact the administration if a slot is missing or incorrect."
      />

      {error && <ErrorAlert message={error} />}

      <div className="stat-grid mb-4" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
        <StatCard label="Weekly classes" value={items.length} detail="Scheduled periods" icon={<CalendarDays />} tone="navy" />
        <StatCard label="Today" value={todayCount} detail={today || "Schedule"} icon={<Clock />} tone="blue" />
        <StatCard label="Subjects" value={subjects} detail={`${faculty} faculty members`} icon={<UserRound />} tone="green" />
      </div>

      <Card>
        <CardHeader
          title="Weekly schedule"
          description={today ? `${today} is highlighted below.` : "All scheduled periods."}
          action={<Badge tone="neutral">{items.length} slots</Badge>}
        />
        {loading ? (
          <SkeletonRows rows={6} />
        ) : items.length ? (
          <div className="overflow-x-auto px-4 pb-4">
            <div className="grid min-w-[1120px] grid-cols-7 gap-2.5">
              {DAYS.map((day) => (
                <div
                  key={day}
                  className={`min-h-[280px] rounded-lg border ${
                    day === today
                      ? "border-blue-300 bg-blue-50/50"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between border-b px-2.5 py-2 ${
                      day === today ? "border-blue-200 bg-blue-100/60" : "border-slate-200 bg-white"
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        day === today ? "text-blue-800" : "text-slate-500"
                      }`}
                    >
                      {day}
                    </span>
                    {day === today && <span className="badge badge-info">Today</span>}
                  </div>
                  <div className="space-y-2 p-2">
                    {byDay[day].map((slot) => (
                      <div key={slot.id} className="rounded-md border border-slate-200 bg-white p-2.5 shadow-sm">
                        <span className="text-[9px] font-bold uppercase tracking-wide text-blue-700">
                          {slot.subjectCode}
                        </span>
                        <p className="mt-0.5 text-[11px] font-semibold leading-snug text-slate-800">
                          {slot.subjectName}
                        </p>
                        <div className="mt-1.5 space-y-1 text-[9.5px] text-slate-500">
                          <div className="flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" />
                            {formatTime(slot.startTime)}–{formatTime(slot.endTime)}
                          </div>
                          <div className="flex items-center gap-1">
                            <UserRound className="h-2.5 w-2.5" />
                            {slot.teacherName || "Faculty"}
                          </div>
                          <div className="flex items-center gap-1">
                            <MapPin className="h-2.5 w-2.5" />
                            {slot.room || "No room"}
                          </div>
                        </div>
                      </div>
                    ))}
                    {!byDay[day].length && (
                      <div className="rounded border border-dashed border-slate-200 px-2 py-5 text-center text-[9.5px] text-slate-400">
                        No classes
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<CalendarDays />}
            title="No timetable published"
            message="Your class timetable will appear here once the administration publishes it."
          />
        )}
      </Card>

      <div className="mt-4 flex items-center gap-2 text-[9.5px] text-slate-400">
        <CalendarDays className="h-3 w-3" />
        Timetable slots are published by the administration and may change during the semester.
      </div>
    </>
  );
}
