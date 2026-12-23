"use client";

import { useEffect, useState } from "react";
import { Building2, CheckCircle2, Percent, ShieldCheck } from "lucide-react";
import { api, ApiError, formatDateTime } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { MetaResponse } from "@/lib/types";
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
  SkeletonRows,
} from "@/components/ui";

interface SettingRecord {
  key: string;
  value: number | string;
  updatedAt?: string;
  updatedBy?: string;
}

interface SettingsResponse {
  threshold: number;
  settings: Record<string, SettingRecord>;
}

export default function AdminSettingsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<SettingsResponse>("/admin/settings");
  const metaApi = useApi<MetaResponse>("/meta");
  const [institutionName, setInstitutionName] = useState("");
  const [threshold, setThreshold] = useState("75");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data) {
      setThreshold(String(data.threshold));
      const stored =
        (data.settings.institution_name?.value as string | undefined) ||
        metaApi.data?.institutionName ||
        "";
      setInstitutionName(stored);
    }
  }, [data, metaApi.data]);

  const save = async () => {
    setSaving(true);
    setFormError(null);
    setSaved(false);
    try {
      await api.put("/admin/settings", {
        institutionName: institutionName.trim(),
        threshold: Number(threshold),
      });
      await reload();
      await metaApi.reload();
      setSaved(true);
      toast.success("Settings updated");
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to save settings");
    } finally {
      setSaving(false);
    }
  };

  const thresholdMeta = data?.settings.attendance_threshold;
  const institutionMeta = data?.settings.institution_name;

  return (
    <>
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Institution identity and the attendance policy used across dashboards, reports, and shortage calculations."
      />

      {error && <ErrorAlert message={error} />}

      {loading ? (
        <Card>
          <SkeletonRows rows={6} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="space-y-4">
            <Card>
              <CardHeader
                title="Institution identity"
                description="Displayed in the sidebar, page headers, and exported reports."
              />
              <div className="stack px-4 pb-4">
                <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-slate-500 shadow-sm">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-700">Academic institution</p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
                      Use the full official name. This value is stored in MongoDB and is editable at any time.
                    </p>
                  </div>
                </div>
                <Input
                  label="Institution name"
                  value={institutionName}
                  onChange={(event) => {
                    setInstitutionName(event.target.value);
                    setSaved(false);
                  }}
                  maxLength={160}
                  required
                />
                {institutionMeta?.updatedAt && (
                  <p className="text-[9.5px] text-slate-400">
                    Last changed {formatDateTime(institutionMeta.updatedAt)}
                  </p>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Attendance policy"
                description="Students below this percentage are flagged as shortage across every class and subject report."
              />
              <div className="stack px-4 pb-4">
                <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <Input
                    label="Minimum attendance"
                    type="number"
                    min={1}
                    max={100}
                    step="0.5"
                    value={threshold}
                    onChange={(event) => {
                      setThreshold(event.target.value);
                      setSaved(false);
                    }}
                    hint="Percentage between 1 and 100."
                  />
                  <div>
                    <p className="label">Quick presets</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[70, 75, 80, 85, 90].map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={`rounded-md border px-3 py-1.5 text-[11px] font-semibold transition ${
                            Number(threshold) === value
                              ? "border-blue-600 bg-blue-50 text-blue-700"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                          }`}
                          onClick={() => {
                            setThreshold(String(value));
                            setSaved(false);
                          }}
                        >
                          {value}%
                        </button>
                      ))}
                    </div>
                    <p className="mt-3 text-[10px] leading-relaxed text-slate-500">
                      Reports recalculate immediately. Existing completed sessions are never edited; only
                      the evaluation threshold changes.
                    </p>
                  </div>
                </div>
                {thresholdMeta?.updatedAt && (
                  <p className="text-[9.5px] text-slate-400">
                    Last changed {formatDateTime(thresholdMeta.updatedAt)}
                  </p>
                )}
              </div>
            </Card>

            {formError && <ErrorAlert message={formError} />}
            {saved && (
              <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10.5px] text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Settings are up to date.
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setThreshold(String(data?.threshold ?? 75));
                  setInstitutionName(
                    (data?.settings.institution_name?.value as string | undefined) ||
                      metaApi.data?.institutionName ||
                      ""
                  );
                  setFormError(null);
                  setSaved(false);
                }}
                disabled={saving}
              >
                Reset
              </Button>
              <Button onClick={save} loading={saving}>
                Save settings
              </Button>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-[#0b2540] p-4 text-white">
              <div className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                <Percent className="h-3 w-3" />
                Policy preview
              </div>
              <p className="mt-3 text-[28px] font-bold leading-none">{Number(threshold) || 0}%</p>
              <p className="mt-1.5 text-[10.5px] text-slate-300">
                Minimum attendance for every student
              </p>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-blue-400 transition-all"
                  style={{ width: `${Math.max(0, Math.min(100, Number(threshold) || 0))}%` }}
                />
              </div>
              <div className="mt-3 flex items-center justify-between text-[9px] text-slate-400">
                <span>0%</span>
                <span>100%</span>
              </div>
            </div>

            <Card>
              <div className="flex items-start gap-3 p-4">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-700">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-700">Audited changes</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                    Every settings update records the actor, timestamp, previous value, and new value in the
                    audit log.
                  </p>
                  <Badge tone="good">Enabled</Badge>
                </div>
              </div>
            </Card>

            <Notice tone="info">
              The threshold affects shortage flags and recovery counts. It does not alter historical
              attendance records.
            </Notice>
          </aside>
        </div>
      )}
    </>
  );
}
