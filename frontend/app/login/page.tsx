"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  ScanFace,
  ShieldCheck,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { useAuth, roleHome } from "@/components/providers";
import { Button, ErrorAlert, Input } from "@/components/ui";

const demoAccounts = [
  { label: "Administrator", email: "admin@campus.edu", password: "Admin@12345" },
  { label: "Teacher", email: "anita@campus.edu", password: "Teacher@12345" },
  { label: "Student", email: "student@campus.edu", password: "Student@12345" },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading: authLoading, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(roleHome(user.role));
    }
  }, [authLoading, user, router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await login(email.trim(), password);
      router.replace(roleHome(signedIn.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (account: (typeof demoAccounts)[number]) => {
    setEmail(account.email);
    setPassword(account.password);
    setError(null);
  };

  if (authLoading) {
    return (
      <div className="screen-loader">
        <div className="brand-mark large">
          <ScanFace className="h-6 w-6" />
        </div>
        <p>Checking your session…</p>
      </div>
    );
  }

  return (
    <div className="login-page">
      <aside className="login-aside">
        <Link href="/" className="login-aside-brand">
          <span className="brand-mark">
            <ScanFace className="h-4 w-4" />
          </span>
          <span>
            <strong>CampusAttend</strong>
            <small>Attendance workspace</small>
          </span>
        </Link>

        <div className="login-aside-main">
          <span className="hero-eyebrow" style={{ background: "rgba(255,255,255,.06)", borderColor: "rgba(255,255,255,.12)", color: "#a9cdf8" }}>
            <ShieldCheck className="h-3 w-3" />
            One account · one workspace
          </span>
          <h1>The right view for every role.</h1>
          <p>
            Sign in once and the portal opens the workspace attached to your account —
            administration, faculty, or student. Permissions are enforced by the server.
          </p>
          <div className="login-aside-points">
            <div className="login-aside-point">
              <CheckCircle2 className="h-4 w-4" />
              <span>Role-appropriate navigation and data boundaries</span>
            </div>
            <div className="login-aside-point">
              <CheckCircle2 className="h-4 w-4" />
              <span>Live lecture attendance with camera-assisted marking</span>
            </div>
            <div className="login-aside-point">
              <CheckCircle2 className="h-4 w-4" />
              <span>Completed-session reporting and shortage recovery guidance</span>
            </div>
            <div className="login-aside-point">
              <CheckCircle2 className="h-4 w-4" />
              <span>Password hashing, expiring sessions, and an audit trail</span>
            </div>
          </div>
        </div>

        <div className="login-aside-foot">
          <span>Attendance Management System</span>
          <span>Secure academic records</span>
        </div>
      </aside>

      <main className="login-main">
        <div className="login-card">
          <Link href="/" className="login-back">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to overview
          </Link>

          <h2>Sign in to your workspace</h2>
          <p className="login-subtitle">
            Use the email address and password issued for your portal account.
          </p>

          <form className="login-form" onSubmit={handleSubmit}>
            {error && <ErrorAlert message={error} />}

            <Input
              label="Email address"
              type="email"
              name="email"
              autoComplete="username"
              placeholder="you@campus.edu"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              disabled={submitting}
            />

            <div className="relative">
              <Input
                label="Password"
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                disabled={submitting}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                className="icon-btn"
                style={{ position: "absolute", right: "3px", bottom: "3px" }}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <Button
              type="submit"
              className="login-submit"
              size="lg"
              loading={submitting}
              icon={<ArrowRight className="h-4 w-4" />}
            >
              Sign in
            </Button>
          </form>

          <div className="login-demo">
            <p className="login-demo-title">
              <Info className="h-3.5 w-3.5" />
              Demo accounts
            </p>
            {demoAccounts.map((account) => (
              <div className="demo-row" key={account.email}>
                <span>
                  <strong className="mr-2 text-slate-600">{account.label}</strong>
                  {account.email}
                </span>
                <button type="button" onClick={() => fillDemo(account)}>
                  Use
                </button>
              </div>
            ))}
          </div>

          <p className="login-footnote">
            Can&apos;t sign in? Contact the administrator who maintains your portal account.
          </p>
        </div>
      </main>
    </div>
  );
}
