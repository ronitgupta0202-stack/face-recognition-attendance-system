"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  GraduationCap,
  KeyRound,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserCog,
  UserX,
} from "lucide-react";
import { api, ApiError, formatDateTime } from "@/lib/api";
import { useApi, useDebouncedValue } from "@/lib/hooks";
import type { Paginated, UserItem } from "@/lib/types";
import { useToast } from "@/components/providers";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  Select,
  SkeletonRows,
  StatusBadge,
  TableWrap,
} from "@/components/ui";

interface UserForm {
  name: string;
  email: string;
  password: string;
  role: "teacher" | "admin";
  employeeId: string;
  department: string;
  status: string;
}

const emptyForm: UserForm = {
  name: "",
  email: "",
  password: "",
  role: "teacher",
  employeeId: "",
  department: "",
  status: "active",
};

export default function AdminFacultyPage() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [role, setRole] = useState("teacher");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const search = useDebouncedValue(q);
  const [modal, setModal] = useState<{ mode: "create" | "edit"; user?: UserItem } | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetUser, setResetUser] = useState<UserItem | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetSaving, setResetSaving] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [deactivateUser, setDeactivateUser] = useState<UserItem | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [oneTime, setOneTime] = useState<{ title: string; email: string; password: string } | null>(null);

  useEffect(() => setPage(1), [search, role, status]);

  const params = new URLSearchParams({ page: String(page), limit: "20" });
  if (role) params.set("role", role);
  if (status) params.set("status", status);
  if (search) params.set("q", search);
  const { data, loading, error, reload } = useApi<Paginated<UserItem>>(`/admin/users?${params.toString()}`);

  const openCreate = () => {
    setForm({ ...emptyForm, role: role === "admin" ? "admin" : "teacher" });
    setFormError(null);
    setModal({ mode: "create" });
  };

  const openEdit = (user: UserItem) => {
    setForm({
      name: user.name,
      email: user.email,
      password: "",
      role: user.role === "admin" ? "admin" : "teacher",
      employeeId: user.employeeId || "",
      department: user.department || "",
      status: user.status,
    });
    setFormError(null);
    setModal({ mode: "edit", user });
  };

  const update = (key: keyof UserForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        employeeId: form.employeeId.trim() || null,
        department: form.department.trim() || null,
      };
      if (modal?.mode === "create") {
        payload.password = form.password;
        await api.post("/admin/users", payload);
        setModal(null);
        await reload();
        toast.success(`${form.role === "teacher" ? "Teacher" : "Administrator"} account created`);
      } else if (modal?.user) {
        payload.status = form.status;
        await api.put(`/admin/users/${modal.user.id}`, payload);
        setModal(null);
        await reload();
        toast.success("Account updated");
      }
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to save the account");
    } finally {
      setSaving(false);
    }
  };

  const resetPassword = async () => {
    if (!resetUser) return;
    setResetSaving(true);
    setResetError(null);
    try {
      const response = await api.post<{ message: string; temporaryPassword?: string }>(
        `/admin/users/${resetUser.id}/reset-password`,
        newPassword.trim() ? { newPassword } : {}
      );
      const email = resetUser.email;
      setResetUser(null);
      setNewPassword("");
      await reload();
      if (response.temporaryPassword) {
        setOneTime({ title: "Temporary password", email, password: response.temporaryPassword });
      } else {
        toast.success("Password reset successfully");
      }
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : "Unable to reset the password");
    } finally {
      setResetSaving(false);
    }
  };

  const deactivate = async () => {
    if (!deactivateUser) return;
    setDeactivating(true);
    try {
      await api.delete(`/admin/users/${deactivateUser.id}`);
      setDeactivateUser(null);
      await reload();
      toast.success("Account deactivated");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to deactivate the account");
    } finally {
      setDeactivating(false);
    }
  };

  const copyPassword = async () => {
    if (!oneTime) return;
    try {
      await navigator.clipboard.writeText(oneTime.password);
      toast.success("Password copied");
    } catch {
      toast.error("Copy is not available in this browser");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Faculty & staff"
        description="Create and maintain administrator and teacher accounts. Student accounts are managed from the Students page."
        actions={
          <Button onClick={openCreate} icon={<Plus className="h-3.5 w-3.5" />}>
            Add account
          </Button>
        }
      />

      {error && <ErrorAlert message={error} />}

      <div className="tabs">
        {[
          { value: "teacher", label: "Teachers" },
          { value: "admin", label: "Administrators" },
          { value: "", label: "All accounts" },
        ].map((tab) => (
          <button
            key={tab.value}
            className={`tab ${role === tab.value ? "tab-active" : ""}`}
            onClick={() => setRole(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <Card>
        <div className="toolbar">
          <div className="field" style={{ flexBasis: 250, maxWidth: 330 }}>
            <label className="label" htmlFor="faculty-search">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="faculty-search"
                className="input pl-8"
                placeholder="Name, email, employee ID"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
          </div>
          <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
          <div className="toolbar-actions">
            <Badge tone="neutral">{data?.total ?? 0} accounts</Badge>
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={6} />
        ) : data?.items.length ? (
          <>
            <TableWrap>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Role</th>
                    <th>Department</th>
                    <th>Last sign-in</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <div className="table-primary">{user.name}</div>
                        <div className="table-secondary">
                          {user.email}
                          {user.employeeId ? ` · ${user.employeeId}` : ""}
                        </div>
                      </td>
                      <td>
                        <Badge tone={user.role === "admin" ? "navy" : "info"}>
                          {user.role === "admin" ? <ShieldCheck className="h-3 w-3" /> : <GraduationCap className="h-3 w-3" />}
                          {user.role}
                        </Badge>
                      </td>
                      <td>{user.department || "—"}</td>
                      <td className="text-[10.5px] text-slate-500">
                        {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never"}
                      </td>
                      <td>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={user.status} />
                          {user.mustChangePassword && user.lastLoginAt === null && (
                            <span className="text-[8.5px] font-semibold uppercase tracking-wide text-amber-600">
                              Temp password
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button className="icon-btn" title="Edit account" onClick={() => openEdit(user)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            className="icon-btn"
                            title="Reset password"
                            onClick={() => {
                              setResetUser(user);
                              setNewPassword("");
                              setResetError(null);
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          {user.status === "active" && (
                            <button
                              className="icon-btn text-red-600 hover:bg-red-50 hover:text-red-700"
                              title="Deactivate account"
                              onClick={() => setDeactivateUser(user)}
                            >
                              <UserX className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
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
            icon={<UserCog />}
            title="No accounts found"
            message={search || status ? "No account matches the current filters." : "Create the first faculty account."}
            action={
              <Button onClick={openCreate} size="sm" icon={<Plus className="h-3.5 w-3.5" />}>
                Add account
              </Button>
            }
          />
        )}
      </Card>

      <div className="mt-4 rounded-lg border border-slate-200 bg-white px-4 py-3 text-[10.5px] leading-relaxed text-slate-500">
        <strong className="text-slate-700">Teacher access:</strong> faculty can only start lectures for subjects
        assigned to them. Assign subjects after creating the account from the Subjects page.
      </div>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === "edit" ? "Edit account" : "Add account"}
        description={
          modal?.mode === "edit"
            ? "Email and role changes follow the backend account rules."
            : "The user will be prompted to change this password after sign-in."
        }
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} loading={saving}>
              {modal?.mode === "edit" ? "Save changes" : "Create account"}
            </Button>
          </>
        }
      >
        <div className="stack">
          {formError && <ErrorAlert message={formError} />}
          <div className="form-grid">
            <Input
              label="Full name"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              required
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(event) => update("email", event.target.value)}
              required
            />
            <Select
              label="Role"
              value={form.role}
              onChange={(event) => update("role", event.target.value)}
              disabled={modal?.mode === "edit"}
            >
              <option value="teacher">Teacher</option>
              <option value="admin">Administrator</option>
            </Select>
            <Input
              label="Employee ID"
              value={form.employeeId}
              onChange={(event) => update("employeeId", event.target.value)}
              hint="Optional internal identifier."
            />
            <Input
              label="Department"
              value={form.department}
              onChange={(event) => update("department", event.target.value)}
            />
            {modal?.mode === "create" ? (
              <Input
                label="Initial password"
                type="password"
                value={form.password}
                onChange={(event) => update("password", event.target.value)}
                required
                hint="At least 8 characters with upper, lower, number, and symbol."
                autoComplete="new-password"
              />
            ) : (
              <Select label="Status" value={form.status} onChange={(event) => update("status", event.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(resetUser)}
        onClose={() => {
          setResetUser(null);
          setNewPassword("");
        }}
        title="Reset password"
        description={resetUser?.email}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetUser(null)} disabled={resetSaving}>
              Cancel
            </Button>
            <Button onClick={resetPassword} loading={resetSaving} icon={<KeyRound className="h-4 w-4" />}>
              Reset password
            </Button>
          </>
        }
      >
        <div className="stack">
          {resetError && <ErrorAlert message={resetError} />}
          <Notice tone="info">
            All active sessions for this account will be revoked. The account must change the password after
            signing in.
          </Notice>
          <Input
            label="New password"
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="Leave blank to generate"
            hint="Optional. Generated passwords are shown once."
            autoComplete="new-password"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(deactivateUser)}
        onClose={() => setDeactivateUser(null)}
        title="Deactivate account"
        description={deactivateUser?.name}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeactivateUser(null)} disabled={deactivating}>
              Keep active
            </Button>
            <Button variant="danger" onClick={deactivate} loading={deactivating} icon={<UserX className="h-4 w-4" />}>
              Deactivate
            </Button>
          </>
        }
      >
        <Notice tone="warn">
          The account will lose access immediately and all active sessions will be revoked. Existing
          attendance and audit records are preserved.
        </Notice>
      </Modal>

      <Modal
        open={Boolean(oneTime)}
        onClose={() => setOneTime(null)}
        title={oneTime?.title || "Temporary password"}
        description="Shown once. Share it through a secure channel."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={copyPassword} icon={<Copy className="h-4 w-4" />}>
              Copy
            </Button>
            <Button onClick={() => setOneTime(null)} icon={<CheckCircle2 className="h-4 w-4" />}>
              Done
            </Button>
          </>
        }
      >
        {oneTime && (
          <div className="stack">
            <div>
              <p className="label">Email</p>
              <p className="mt-1 text-[12px] text-slate-700">{oneTime.email}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[13px] font-semibold text-slate-800">
              {oneTime.password}
            </div>
            <Notice tone="warn">This password cannot be retrieved again from this screen.</Notice>
          </div>
        )}
      </Modal>
    </>
  );
}
