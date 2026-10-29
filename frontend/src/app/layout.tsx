import type { Metadata } from "next";
import "../styles/globals.css";
import RootShell from "../components/layout/RootShell";
import Toaster from "../components/ui/Toast";
import { geistMono, hankenGrotesk } from "../styles/fonts";

// Título da aba. O ícone vem de app/favicon.ico, app/icon.png e app/apple-icon.png.
export const metadata: Metadata = {
  title: "Hotel Marazul",
  applicationName: "Hotel Marazul",
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${hankenGrotesk.variable} ${geistMono.variable}`}>
      <body>
        <RootShell>{children}</RootShell>
        <Toaster />
      </body>
    </html>
  );
}
