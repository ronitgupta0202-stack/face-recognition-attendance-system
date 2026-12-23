import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL || "http://127.0.0.1:5000";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/signin", destination: "/login", permanent: false },
      { source: "/signup", destination: "/login", permanent: false },
      { source: "/dashboard", destination: "/login", permanent: false },
      { source: "/teacher/dashboard", destination: "/teacher", permanent: false },
      { source: "/teacher/start-session", destination: "/teacher/sessions", permanent: false },
      { source: "/teacher/updatedetails", destination: "/account", permanent: false },
      { source: "/student/demo-session", destination: "/student", permanent: false },
      { source: "/student/registrationform", destination: "/student/profile", permanent: false },
      { source: "/student/updatedetails", destination: "/student/profile", permanent: false },
      { source: "/student/view-attendance", destination: "/student/attendance", permanent: false },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backend}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
