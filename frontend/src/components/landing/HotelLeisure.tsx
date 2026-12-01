"use client";

import Image from "next/image";
import { useState } from "react";
import PhotoLightbox from "./PhotoLightbox";
import SectionLabel from "./SectionLabel";
import { LEISURE_PHOTOS } from "./landing-content";
import styles from "./landing.module.css";

export default function HotelLeisure() {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  return (
    <section id="lazer" className={styles.leisure} aria-labelledby="leisure-title">
      <div className={styles.sectionHeading}>
        <SectionLabel index="03">Lazer</SectionLabel>
        <h2 id="leisure-title">Fazer nada. Ou fazer <em>de tudo um pouco</em>.</h2>
        <p>Piscinas, espaço kids, sala de jogos e salas de estar. Dá para passar o dia sem sair do hotel.</p>
      </div>
      {/* No celular vira uma faixa que desliza para o lado. */}
      <ul className={styles.leisureGrid}>
        {LEISURE_PHOTOS.map((photo, index) => (
          <li key={photo.src}>
            <button type="button" onClick={() => setLightboxIndex(index)} aria-label={`Ampliar: ${photo.title}`}>
              <span className={styles.leisurePhoto}>
                <Image src={photo.src} alt={photo.alt} fill sizes={index === 0 ? "(max-width: 860px) 80vw, 66vw" : "(max-width: 860px) 80vw, 33vw"} />
              </span>
            </button>
            <h3>{photo.title}</h3>
            <p>{photo.caption}</p>
          </li>
        ))}
      </ul>
      <PhotoLightbox photos={LEISURE_PHOTOS} index={lightboxIndex} onIndexChange={setLightboxIndex} label="Fotos do lazer" />
    </section>
  );
}
