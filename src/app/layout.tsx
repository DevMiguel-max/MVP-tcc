import type { ReactNode } from "react";
import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./globals.css";
import { AccessGate } from "@/components/AccessGate";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "OREMETRIX",
  description: "Sistema de medição online da umidade de minério de ferro",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <AccessGate>{children}</AccessGate>
      </body>
    </html>
  );
}
