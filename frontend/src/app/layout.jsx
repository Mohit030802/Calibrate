import { IBM_Plex_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import SpatialShell from "@/components/SpatialShell";

const sans = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = {
  title: "Calibrate — Autonomous AI Pipeline Optimizer",
  description: "Spatial AI pipeline auditing, safe diff triage, in-app PR Studio, and post-merge impact telemetry.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="font-sans">
        <SpatialShell>{children}</SpatialShell>
      </body>
    </html>
  );
}
