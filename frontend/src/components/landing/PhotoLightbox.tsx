"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import type { HotelPhoto } from "./landing-content";
import styles from "./landing.module.css";

type Props = {
  photos: HotelPhoto[];
  index: number | null;
  onIndexChange: (index: number | null) => void;
  label: string;
};

// <dialog> nativo: foco preso, Esc fecha e o fundo fica inerte sem biblioteca.
export default function PhotoLightbox({ photos, index, onIndexChange, label }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = index !== null;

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
  const photo = index === null ? null : photos[index];

  return (
    <dialog ref={dialogRef} className={styles.lightbox} aria-label={label}
      onClose={() => onIndexChange(null)}
      onClick={event => { if (event.target === event.currentTarget) onIndexChange(null); }}
      onKeyDown={event => {
        if (event.key === "ArrowRight") step(1);
        if (event.key === "ArrowLeft") step(-1);
      }}>
      {photo && <>
        <div className={styles.lightboxPhoto}>
          <Image key={photo.src} className={styles.photoTransition} src={photo.src} alt={photo.alt}
            fill sizes="100vw" style={{ objectFit: "contain" }} />
        </div>
        <div className={styles.lightboxBar}>
          <p aria-live="polite">{photo.caption ?? photo.alt}<span>{index! + 1} / {photos.length}</span></p>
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
