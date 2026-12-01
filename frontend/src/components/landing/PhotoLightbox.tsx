"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import type { HotelPhoto } from "./landing-content";
import styles from "./landing.module.css";

type Props = {
  photos: HotelPhoto[];
  index: number | null;
  onIndexChange: (index: number | null) => void;
  /** Recebe a última foto vista, para quem abriu a ampliação acompanhar. */
  onClose?: (lastIndex: number) => void;
  label: string;
};

// <dialog> nativo: foco preso, Esc fecha e o fundo fica inerte sem biblioteca.
// A entrada e a saída são do CSS (@starting-style); trocar de foto pelas setas não anima.
export default function PhotoLightbox({ photos, index, onIndexChange, onClose, label }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Durante a saída o índice já é null; a última foto continua na tela até o fim do fade.
  // Antes da primeira abertura não monta foto nenhuma.
  const [shownIndex, setShownIndex] = useState<number | null>(index);
  const open = index !== null;
  if (index !== null && index !== shownIndex) setShownIndex(index);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const step = (delta: number) => {
    if (index === null) return;
    onIndexChange((index + delta + photos.length) % photos.length);
  };
  const photo = shownIndex === null ? null : photos[shownIndex];

  return (
    <dialog ref={dialogRef} className={styles.lightbox} aria-label={label}
      onClose={() => {
        if (shownIndex !== null) onClose?.(shownIndex);
        onIndexChange(null);
      }}
      onClick={event => { if (event.target === event.currentTarget) onIndexChange(null); }}
      onKeyDown={event => {
        if (event.key === "ArrowRight") step(1);
        if (event.key === "ArrowLeft") step(-1);
      }}>
      {photo && <>
        <div className={styles.lightboxPhoto}>
          <Image key={photo.src} src={photo.src} alt={photo.alt} fill sizes="100vw" style={{ objectFit: "contain" }} />
        </div>
        <div className={styles.lightboxBar}>
          <p aria-live="polite">{photo.caption ?? photo.alt}<span>{shownIndex! + 1} / {photos.length}</span></p>
          <div>
            <button type="button" aria-label="Foto anterior" onClick={() => step(-1)}><ArrowLeft aria-hidden="true" /></button>
            <button type="button" aria-label="Próxima foto" onClick={() => step(1)}><ArrowRight aria-hidden="true" /></button>
            <button type="button" aria-label="Fechar" onClick={() => onIndexChange(null)} autoFocus><X aria-hidden="true" /></button>
          </div>
        </div>
      </>}
    </dialog>
  );
}
