"use client";

import Link from "next/link";
import {
  BadgeCheck,
  CalendarDays,
  GraduationCap,
  Mail,
  Phone,
  ScanFace,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { formatDate, formatDateTime } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { ClassItem, StudentProfile } from "@/lib/types";
import { useAuth } from "@/components/providers";
import {
  Badge,
  Card,
  CardHeader,
  ErrorAlert,
  PageHeader,
  SkeletonRows,
} from "@/components/ui";

interface StudentProfileResponse {
  student: StudentProfile;
  class: ClassItem;
  account: { name?: string; email?: string };
}

function Detail({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
      <dt className="shrink-0 text-[10px] font-medium text-slate-500">{label}</dt>
      <dd className="text-right text-[10.5px] font-semibold text-slate-800">{value || "—"}</dd>
    </div>
  );
}

export default function StudentProfilePage() {
  const { user } = useAuth();
  const { data, loading, error } = useApi<StudentProfileResponse>("/student/profile");

  if (loading) {
    return (
      <>
        <PageHeader eyebrow="My account" title="Profile" />
        <Card>
          <SkeletonRows rows={7} />
        </Card>
      </>
    );
  }

  if (error || !data) {
    return (
      <>
        <PageHeader eyebrow="My account" title="Profile" />
        <ErrorAlert message={error || "Unable to load your profile"} />
      </>
    );
  }

  const student = data.student;
  const cls = data.class;
  const initials = (student.studentName || user?.name || "S")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <>
      <PageHeader
        eyebrow="My account"
        title="Profile"
        description="Your student record, academic details, and account information."
        actions={
          <Link href="/account" className="btn btn-secondary btn-md">
            <ShieldCheck className="h-4 w-4" />
            Account settings
          </Link>
        }
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-4 px-4 py-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[17px] font-bold text-blue-700 ring-1 ring-blue-100">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-bold text-slate-900">{student.studentName}</h2>
              <Badge tone={student.status === "active" ? "good" : "neutral"}>
                {student.status === "active" ? "Active" : student.status || "Inactive"}
              </Badge>
              {student.faceRegisteredAt ? (
                <Badge tone="info">
                  <ScanFace className="mr-1 inline h-2.5 w-2.5" /> Face registered
                </Badge>
              ) : (
                <Badge tone="warn">Face not registered</Badge>
              )}
            </div>
            <p className="mt-1 text-[10.5px] text-slate-500">
              Roll no. <span className="font-mono font-semibold text-slate-700">{student.studentId}</span>
              {" · "}
              {cls.code || "Class"} {cls.name ? `— ${cls.name}` : ""}
            </p>
          </div>
          <div className="flex flex-col items-start gap-1 text-[9.5px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <Mail className="h-3 w-3" /> {student.email}
            </span>
            {student.phone && (
              <span className="flex items-center gap-1.5">
                <Phone className="h-3 w-3" /> {student.phone}
              </span>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Personal information"
            description="As recorded by the administration."
            action={<UserRound className="h-4 w-4 text-slate-400" />}
          />
          <dl className="px-4 pb-3">
            <Detail label="Full name" value={student.studentName} />
            <Detail label="Roll number" value={student.studentId} />
            <Detail label="Email" value={student.email} />
            <Detail label="Phone" value={student.phone} />
            <Detail label="Gender" value={student.gender} />
            <Detail label="Date of birth" value={student.dob ? formatDate(student.dob) : null} />
            <Detail label="Address" value={student.address} />
          </dl>
        </Card>

        <Card>
          <CardHeader
            title="Academic details"
            description="Class and enrollment information."
            action={<GraduationCap className="h-4 w-4 text-slate-400" />}
          />
          <dl className="px-4 pb-3">
            <Detail label="Class" value={cls.name} />
            <Detail label="Class code" value={cls.code} />
            <Detail label="Department" value={student.department || cls.department} />
            <Detail label="Semester" value={student.semester || cls.semester} />
            <Detail label="Section" value={student.section || cls.section} />
            <Detail label="Academic year" value={cls.academicYear} />
            <Detail label="Admission year" value={student.admissionYear} />
          </dl>
        </Card>

        <Card>
          <CardHeader
            title="Guardian & emergency contact"
            description="Used by the institution when needed."
            action={<Phone className="h-4 w-4 text-slate-400" />}
          />
          <dl className="px-4 pb-3">
            <Detail label="Guardian name" value={student.guardianName} />
            <Detail label="Guardian phone" value={student.guardianPhone} />
            <Detail label="Student phone" value={student.phone} />
          </dl>
        </Card>

        <Card>
          <CardHeader
            title="Account & security"
            description="Your sign-in and biometric details."
            action={<ShieldCheck className="h-4 w-4 text-slate-400" />}
          />
          <dl className="px-4 pb-3">
            <Detail label="Account name" value={data.account.name || user?.name} />
            <Detail label="Sign-in email" value={data.account.email || user?.email} />
            <Detail label="Role" value="Student" />
            <Detail
              label="Face registered"
              value={student.faceRegisteredAt ? formatDateTime(student.faceRegisteredAt) : "Not registered"}
            />
            <Detail
              label="Face samples"
              value={student.faceImageCount ? `${student.faceImageCount} images` : null}
            />
          </dl>
          <div className="border-t border-slate-100 px-4 py-3">
            <Link href="/account" className="btn btn-secondary btn-sm">
              <ShieldCheck className="h-3.5 w-3.5" /> Change password
            </Link>
          </div>
        </Card>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-start gap-2">
          <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <p className="text-[9.5px] leading-relaxed text-slate-500">
            Student records are maintained by the administration. If any detail is incorrect, contact the
            academic office. Face registration is performed by an administrator and is used only for
            classroom attendance.
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 text-[9.5px] text-slate-400">
        <CalendarDays className="h-3 w-3" />
        Profile details reflect the institution&apos;s current student register.
      </div>
    </>
  );
}
