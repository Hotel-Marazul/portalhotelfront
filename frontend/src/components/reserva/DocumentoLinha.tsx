import type { ComponentProps, ReactNode } from "react";
import { cx } from "../ui/cx";
import type { DocumentStatus } from "./documento-status";

const TONES: Record<DocumentStatus["tone"], string> = {
  ok: "text-accent",
  pending: "text-warn-fg",
  muted: "text-fg-3",
};

interface DocumentoLinhaProps {
  name: string;
  status: DocumentStatus | null;
  children: ReactNode;
}

/** Uma linha do bloco "Documentos" da reserva: nome, situação da assinatura e ações curtas. */
export default function DocumentoLinha({ name, status, children }: DocumentoLinhaProps) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 max-[639px]:grid-cols-[minmax(0,1fr)_auto]">
      <span className="text-[13px] font-semibold text-fg">{name}</span>
      <span className={cx("truncate text-xs max-[639px]:col-span-2 max-[639px]:row-start-2", status ? TONES[status.tone] : "text-fg-3")} title={status?.title}>
        {status?.text ?? "…"}
      </span>
      <span className="flex flex-wrap justify-end gap-0.5">{children}</span>
    </div>
  );
}

interface DocumentoAcaoProps extends ComponentProps<"button"> {
  /** Destaca a ação que falta (pedir a assinatura de um documento ainda não assinado). */
  highlight?: boolean;
}

/** Ação curta da linha (Pedir assinatura, Baixar, Enviar). */
export function DocumentoAcao({ highlight, className, type = "button", ...props }: DocumentoAcaoProps) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-control border px-2.5 text-[13px] font-medium transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0",
        highlight ? "border-accent-200 bg-accent-50 text-accent hover:bg-accent-100" : "border-transparent text-fg hover:bg-muted",
        className
      )}
      {...props}
    />
  );
}
