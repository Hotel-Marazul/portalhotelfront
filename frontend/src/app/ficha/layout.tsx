import type { Metadata } from "next";

// Página do titular: não entra em buscador.
export const metadata: Metadata = {
  title: "Ficha de entrada · Hotel Marazul",
  robots: { index: false, follow: false }
};

export default function FichaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
