import type { ReactNode } from "react";
import styles from "./landing.module.css";

/** Rótulo de seção: número em itálico e nome, como num índice. */
export default function SectionLabel({ index, children }: { index: string; children: ReactNode }) {
  return <p className={styles.eyebrow}><span>{index}</span>{children}</p>;
}
