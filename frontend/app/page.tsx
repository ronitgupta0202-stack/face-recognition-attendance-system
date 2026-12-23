import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Mail,
  ScanFace,
  ShieldCheck,
  TriangleAlert,
  UserRound,
  Users,
} from "lucide-react";

const contactName = process.env.NEXT_PUBLIC_CONTACT_NAME || "Ronit";
const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "ronitgupta283@gmail.com";

const features = [
  {
    icon: Camera,
    title: "Face-assisted attendance",
    copy: "Faculty capture a live classroom frame. Recognised students are marked present, with every result visible before the lecture closes.",
  },
  {
    icon: CalendarDays,
    title: "Timetable-led sessions",
    copy: "Weekly schedules and subject assignments keep every lecture tied to the right class, teacher, and time slot.",
  },
  {
    icon: TriangleAlert,
    title: "Shortage visibility",
    copy: "Subject-wise attendance against a configurable threshold, including how many consecutive lectures a student needs to recover.",
  },
  {
    icon: BarChart3,
    title: "Reports that reconcile",
    copy: "Class and subject reports are calculated from completed sessions only, with CSV exports for academic review.",
  },
  {
    icon: ShieldCheck,
    title: "Role-aware security",
    copy: "Administrators, faculty, and students see exactly their own workspace. Sensitive actions are protected on the server.",
  },
  {
    icon: BookOpenCheck,
    title: "An accountable record",
    copy: "Every manual correction, closure, and account change is written to an append-only audit trail with a reason.",
  },
];

export default function LandingPage() {
  return (
    <div className="public-page">
      <header className="site-header">
        <div className="site-header-inner">
          <Link href="/" className="site-brand" aria-label="CampusAttend home">
            <span className="brand-mark">
              <ScanFace className="h-4 w-4" />
            </span>
            <span className="site-brand-name">
              CampusAttend
              <small>Attendance workspace</small>
            </span>
          </Link>
          <nav className="site-nav" aria-label="Landing navigation">
            <a className="site-nav-link" href="#features">
              Features
            </a>
            <a className="site-nav-link" href="#workflow">
              Workflow
            </a>
            <a className="site-nav-link" href="#contact">
              Contact
            </a>
            <Link href="/login" className="btn btn-primary btn-md">
              Sign in
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <div className="site-shell">
          <section className="landing-hero">
            <div>
              <span className="hero-eyebrow">
                <ShieldCheck className="h-3 w-3" />
                Secure academic attendance
              </span>
              <h1 className="hero-title">
                Attendance that stays <span className="hero-accent">accountable.</span>
              </h1>
              <p className="hero-copy">
                One workspace for class rosters, lecture schedules, face-assisted attendance,
                shortage tracking, and an audit trail that academic teams can trust.
              </p>
              <div className="hero-actions">
                <Link href="/login" className="btn btn-primary btn-lg">
                  Open the portal
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a href="#contact" className="btn btn-secondary btn-lg">
                  Contact the maintainer
                </a>
              </div>
              <div className="hero-notes">
                <span className="hero-note">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Role-based access
                </span>
                <span className="hero-note">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Server-side validation
                </span>
                <span className="hero-note">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Auditable changes
                </span>
              </div>
            </div>

            <div className="hero-panel" aria-label="Portal role preview">
              <div className="hero-panel-head">
                <div>
                  <strong>Unified attendance workspace</strong>
                  <small>One secure entry point · three focused experiences</small>
                </div>
                <ShieldCheck className="h-5 w-5 text-[#8bb9f8]" />
              </div>
              <div className="hero-panel-body">
                <div className="preview-row">
                  <span className="preview-icon">
                    <ClipboardCheck className="h-4 w-4" />
                  </span>
                  <span className="preview-copy">
                    <strong>Administration</strong>
                    <span>People, classes, policy, reports, and audit</span>
                  </span>
                  <span className="badge badge-navy">Admin</span>
                </div>
                <div className="preview-row">
                  <span className="preview-icon">
                    <GraduationCap className="h-4 w-4" />
                  </span>
                  <span className="preview-copy">
                    <strong>Faculty workspace</strong>
                    <span>Today&apos;s lectures, live marking, subject reports</span>
                  </span>
                  <span className="badge badge-info">Teacher</span>
                </div>
                <div className="preview-row">
                  <span className="preview-icon">
                    <UserRound className="h-4 w-4" />
                  </span>
                  <span className="preview-copy">
                    <strong>Student portal</strong>
                    <span>Attendance, subjects, timetable, and profile</span>
                  </span>
                  <span className="badge badge-neutral">Student</span>
                </div>
                <div className="preview-foot">
                  <span>Every request is scoped to the signed-in account.</span>
                  <span className="inline">
                    <span className="live-dot" /> Ready
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="landing-section landing-section-white" id="features">
          <div className="site-shell">
            <p className="section-kicker">What the system handles</p>
            <h2 className="section-heading">Built around the academic record</h2>
            <p className="section-copy">
              The portal connects the people, schedule, and attendance data that normally live in
              separate spreadsheets — without hiding how a result was produced.
            </p>
            <div className="feature-grid">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article className="feature-card" key={feature.title}>
                    <span className="feature-icon">
                      <Icon />
                    </span>
                    <h3>{feature.title}</h3>
                    <p>{feature.copy}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="landing-section" id="workflow">
          <div className="site-shell">
            <div className="grid-2 items-start gap-10">
              <div>
                <p className="section-kicker">The daily workflow</p>
                <h2 className="section-heading">From timetable to a defensible record</h2>
                <p className="section-copy">
                  A normal lecture moves through a short, traceable sequence. Nothing is counted
                  until the session is completed.
                </p>
                <div className="mt-7 space-y-5">
                  {[
                    {
                      icon: CalendarDays,
                      title: "Schedule the week",
                      copy: "Administrators publish classes, subjects, teacher assignments, and time slots.",
                    },
                    {
                      icon: Camera,
                      title: "Run the lecture",
                      copy: "Faculty start a live session. Every active student starts absent until recognised or marked manually.",
                    },
                    {
                      icon: BarChart3,
                      title: "Close and review",
                      copy: "Closing the session locks its statistics. Reports, shortages, and audit history update from completed data.",
                    },
                  ].map((step, index) => {
                    const Icon = step.icon;
                    return (
                      <div className="flex items-start gap-4" key={step.title}>
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-sm font-bold text-[#1f5aa6] shadow-sm">
                          {index + 1}
                        </span>
                        <div>
                          <h3 className="flex items-center gap-2 text-[13px] font-bold text-slate-800">
                            <Icon className="h-4 w-4 text-slate-400" />
                            {step.title}
                          </h3>
                          <p className="mt-1 max-w-md text-[11.5px] leading-relaxed text-slate-500">
                            {step.copy}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <h3 className="card-title">Designed for three kinds of work</h3>
                    <p className="card-description">Each role receives a focused set of responsibilities.</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="space-y-5">
                    <div className="flex items-start gap-3">
                      <span className="stat-icon stat-navy shrink-0">
                        <Users className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[12px] font-bold text-slate-800">Administration</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                          Manage student records and portal accounts, assign faculty, build the
                          timetable, review shortages, and inspect the audit trail.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <span className="stat-icon stat-blue shrink-0">
                        <GraduationCap className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[12px] font-bold text-slate-800">Faculty</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                          See today&apos;s assigned lectures, start and close sessions, mark
                          attendance with the camera or manually, and export subject reports.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <span className="stat-icon stat-green shrink-0">
                        <UserRound className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[12px] font-bold text-slate-800">Students</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                          Check overall and subject-wise attendance, understand what is needed to
                          recover a shortage, and follow the class timetable.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[10.5px] leading-relaxed text-slate-500">
                    Face recognition is an assistive marking tool. A manual correction always
                    requires a reason and leaves an audit entry.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section landing-section-white" id="contact">
          <div className="site-shell">
            <p className="section-kicker">Contact</p>
            <h2 className="section-heading">Project and access enquiries</h2>
            <p className="section-copy">
              For questions about the attendance workflow, demo access, or the project itself,
              use the contact details below.
            </p>

            <div className="contact-grid">
              <div className="contact-main">
                <h3 className="contact-name">{contactName}</h3>
                <p className="contact-role">Maintainer · Attendance Management System</p>
                <div className="contact-item">
                  <span className="contact-item-icon">
                    <Mail className="h-4 w-4" />
                  </span>
                  <div>
                    <span className="contact-item-label">Email</span>
                    <a className="contact-item-value" href={`mailto:${contactEmail}`}>
                      {contactEmail}
                    </a>
                  </div>
                </div>
                <div className="contact-item">
                  <span className="contact-item-icon">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <span className="contact-item-label">Access</span>
                    <span className="contact-item-value">Demo credentials are available on the sign-in page.</span>
                  </div>
                </div>
                <div className="contact-item">
                  <span className="contact-item-icon">
                    <ClipboardCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <span className="contact-item-label">Scope</span>
                    <span className="contact-item-value">Academic attendance, reporting, and audit</span>
                  </div>
                </div>
              </div>

              <div className="contact-side">
                <h3>Before you sign in</h3>
                <p>
                  Portal accounts are created by the administration team. Students should use the
                  email address on their student record. Faculty and administrator accounts are
                  issued separately.
                </p>
                <div className="contact-tags">
                  <span className="contact-tag">Flask API</span>
                  <span className="contact-tag">MongoDB</span>
                  <span className="contact-tag">Next.js</span>
                  <span className="contact-tag">Face recognition</span>
                  <span className="contact-tag">Role-based access</span>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Link href="/login" className="btn btn-primary btn-md">
                    Sign in to the portal
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <a href={`mailto:${contactEmail}`} className="btn btn-secondary btn-md">
                    Send an email
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="site-shell">
          <section className="landing-cta">
            <div>
              <h2>Ready to review today&apos;s attendance?</h2>
              <p>Sign in with the role assigned to your account. The portal will open the right workspace.</p>
            </div>
            <Link href="/login" className="btn btn-on-dark btn-lg">
              Continue to sign in
              <ArrowRight className="h-4 w-4" />
            </Link>
          </section>
        </div>
      </main>

      <footer className="site-footer">
        <div className="site-shell">
          <div className="site-footer-inner">
            <span>© {new Date().getFullYear()} CampusAttend · Attendance Management System</span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3 w-3" />
              Secure academic record keeping
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
