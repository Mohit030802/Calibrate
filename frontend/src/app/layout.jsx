import { IBM_Plex_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import SpatialShell from "@/components/SpatialShell";
import { ThemeProvider } from "@/components/ThemeProvider";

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

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('calibrate-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans">
        <ThemeProvider>
          <SpatialShell>{children}</SpatialShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
