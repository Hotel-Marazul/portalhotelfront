import type { Metadata } from "next";

// Página do hóspede: não entra em buscador nem guarda o link no histórico de indexação.
export const metadata: Metadata = {
  title: "Assinatura do termo · Hotel Marazul",
  robots: { index: false, follow: false }
};

export default function AssinarLayout({ children }: { children: React.ReactNode }) {
  return children;
}
