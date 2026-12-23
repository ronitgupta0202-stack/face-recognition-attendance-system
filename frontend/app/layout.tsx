import "./globals.css";
import type { Metadata } from "next";
import { AuthProvider, ToastProvider } from "@/components/providers";

export const metadata: Metadata = {
  title: "CampusAttend — Attendance Management",
  description:
    "A secure attendance management portal for administrators, faculty, and students, with face-recognition assisted lecture attendance.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
