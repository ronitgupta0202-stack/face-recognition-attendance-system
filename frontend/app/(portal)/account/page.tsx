"use client";

import { useState } from "react";
import { Eye, EyeOff, KeyRound, LogOut, Mail, ShieldCheck, UserRound } from "lucide-react";
import { api, ApiError, initials } from "@/lib/api";
import { useAuth } from "@/components/providers";
import { useToast } from "@/components/providers";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ErrorAlert,
  Input,
  Notice,
  PageHeader,
  StatusBadge,
} from "@/components/ui";

export default function AccountPage() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitPassword = async () => {
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("The new password and confirmation do not match");
      return;
    }
    setSaving(true);
    try {
      await api.post("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated successfully");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to change the password");
    } finally {
      setSaving(false);
    }
  };

  const roleLabel =
    user?.role === "admin" ? "Administrator" : user?.role === "teacher" ? "Faculty" : "Student";

  return (
    <>
      <PageHeader
        eyebrow="Personal settings"
        title="My account"
        description="Your identity, access level, and sign-in security."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-4 py-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#0b2540] text-[17px] font-bold text-white">
                {initials(user?.name)}
              </div>
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold tracking-tight text-slate-900">
                  {user?.name || "Account"}
                </h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Mail className="h-3 w-3" />
                  {user?.email || "—"}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <Badge tone={user?.role === "admin" ? "navy" : user?.role === "teacher" ? "info" : "neutral"}>
                  {roleLabel}
                </Badge>
                <StatusBadge status={user?.status || "active"} />
              </div>
            </div>

            <div className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2">
              <div>
                <p className="label">Full name</p>
                <p className="mt-1 text-[11.5px] text-slate-800">{user?.name || "—"}</p>
              </div>
              <div>
                <p className="label">Email address</p>
                <p className="mt-1 break-all text-[11.5px] text-slate-800">{user?.email || "—"}</p>
              </div>
              {user?.role !== "student" ? (
                <>
                  <div>
                    <p className="label">Employee ID</p>
                    <p className="mt-1 text-[11.5px] text-slate-800">{user?.employeeId || "Not assigned"}</p>
                  </div>
                  <div>
                    <p className="label">Department</p>
                    <p className="mt-1 text-[11.5px] text-slate-800">{user?.department || "Not assigned"}</p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <p className="label">Student roll number</p>
                    <p className="mt-1 font-mono text-[11.5px] text-slate-800">
                      {user?.student?.studentId || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="label">Class</p>
                    <p className="mt-1 text-[11.5px] text-slate-800">
                      {user?.student?.department || "—"}
                      {user?.student?.semester ? ` · Semester ${user.student.semester}` : ""}
                      {user?.student?.section ? ` · ${user.student.section}` : ""}
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="border-t border-slate-100 px-4 py-3">
              <p className="text-[9.5px] leading-relaxed text-slate-400">
                Profile details are maintained by the administration. Contact the office if any information
                is incorrect.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Change password"
              description="Use at least 8 characters with a mix of letters and numbers."
            />
            <div className="stack px-4 pb-4">
              {error && <ErrorAlert message={error} />}
              <div className="form-grid">
                <Input
                  label="Current password"
                  type={showPasswords ? "text" : "password"}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <div className="field">
                  <label className="label" htmlFor="new-password">New password</label>
                  <div className="relative">
                    <input
                      id="new-password"
                      className="input pr-9"
                      type={showPasswords ? "text" : "password"}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      onClick={() => setShowPasswords((value) => !value)}
                      aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                    >
                      {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <Input
                  label="Confirm new password"
                  type={showPasswords ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
              <div className="flex justify-end">
                <Button
                  onClick={submitPassword}
                  loading={saving}
                  disabled={!currentPassword || !newPassword || !confirmPassword}
                  icon={<KeyRound className="h-4 w-4" />}
                >
                  Update password
                </Button>
              </div>
            </div>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <div className="flex items-start gap-3 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-700">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-700">Session security</p>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                  Your access token is stored in this browser. Signing out revokes the session immediately.
                </p>
              </div>
            </div>
            <div className="border-t border-slate-100 p-4">
              <Button
                variant="secondary"
                onClick={logout}
                icon={<LogOut className="h-4 w-4" />}
                className="w-full justify-center"
              >
                Sign out
              </Button>
            </div>
          </Card>

          <Card>
            <div className="flex items-start gap-3 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                <UserRound className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-700">Access level</p>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                  {user?.role === "admin" &&
                    "Full administrative access to academic setup, accounts, reporting, and audit history."}
                  {user?.role === "teacher" &&
                    "Faculty access to assigned subjects, live attendance sessions, and class reports."}
                  {user?.role === "student" &&
                    "Student access to your own attendance history, timetable, and profile."}
                </p>
              </div>
            </div>
          </Card>

          <Notice tone="info">
            Password changes are recorded in the audit log. Other active sessions remain signed in unless an
            administrator resets your password.
          </Notice>
        </aside>
      </div>
    </>
  );
}
