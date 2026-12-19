"use client";

import { AssistantDock } from "../assistant/AssistantProvider";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";

// Larguras do painel à direita. md: formulários comuns (520 px). lg: tarifa especial (920 px).
export type SheetSize = "md" | "lg";

const SIZES: Record<SheetSize, string> = {
  md: "w-[min(520px,calc(100vw-16px))]",
  lg: "w-[min(920px,calc(100vw-16px))]",
};

interface SheetProps {
  /** "side": encostado à direita (padrão). "center": no centro da tela, largo, para telas com duas colunas. */
  placement?: "side" | "center";
  /** Troca o padding e a rolagem do corpo, para quem organiza as próprias colunas. */
  bodyClassName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  closeLabel?: string;
  // Fica à esquerda do botão de fechar: chips de status, ações do cabeçalho.
  headerAside?: ReactNode;
  footer?: ReactNode;
  size?: SheetSize;
  children: ReactNode;
}

// Abre por cima da tela de origem, encostado à direita. O corpo rola por dentro; cabeçalho e rodapé ficam fixos.
export default function Sheet({ open, onOpenChange, title, description, closeLabel = "Fechar", headerAside, footer, size = "md", placement = "side", bodyClassName, children }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1300] bg-overlay" />
        <Dialog.Content
          className={cx(
            "fixed z-[1300] flex flex-col overflow-hidden rounded-panel bg-surface text-fg shadow-sheet",
            placement === "center"
              ? "top-1/2 left-1/2 h-[min(880px,calc(100dvh-16px))] w-[min(1160px,calc(100vw-16px))] -translate-x-1/2 -translate-y-1/2"
              : cx("top-2 right-2 bottom-2", SIZES[size]),
          )}
          // Sem descrição, o Radix pede aria-describedby explícito.
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          {!footer && <AssistantDock />}
          {placement === "center" ? (
            // No celular o título divide a linha só com o fechar; status e descrição descem, na largura toda.
            <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 border-b border-rule px-6 pt-5 pb-4 max-[639px]:px-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <Dialog.Title className="col-start-1 row-start-1 m-0 text-[22px] leading-tight font-semibold tracking-[-0.02em] max-[639px]:text-[19px]">{title}</Dialog.Title>
              {headerAside && <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">{headerAside}</div>}
              <Dialog.Close
                aria-label={closeLabel}
                className="col-start-2 row-start-1 grid size-9 shrink-0 place-items-center rounded-control text-fg-2 transition-colors hover:bg-muted hover:text-fg sm:col-start-3"
              >
                <X aria-hidden="true" className="size-4" />
              </Dialog.Close>
              {description && <Dialog.Description className="col-span-full m-0 text-[13px] text-fg-2">{description}</Dialog.Description>}
            </header>
          ) : (
            <header className="flex items-start gap-3 border-b border-rule px-6 pt-5 pb-4">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Dialog.Title className="m-0 text-[22px] leading-tight font-semibold tracking-[-0.02em]">{title}</Dialog.Title>
                {description && <Dialog.Description className="m-0 text-[13px] text-fg-2">{description}</Dialog.Description>}
              </div>
              {headerAside}
              <Dialog.Close
                aria-label={closeLabel}
                className="grid size-9 shrink-0 place-items-center rounded-control text-fg-2 transition-colors hover:bg-muted hover:text-fg"
              >
                <X aria-hidden="true" className="size-4" />
              </Dialog.Close>
            </header>
          )}
          <div className={bodyClassName ?? "min-h-0 flex-1 overflow-y-auto px-6 py-5"}>{children}</div>
          {footer && <footer className="flex items-center justify-end gap-2 border-t border-rule px-6 py-4"><AssistantDock inline />{footer}</footer>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
