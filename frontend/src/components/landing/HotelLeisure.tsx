"use client";

import Image from "next/image";
import { useState } from "react";
import PhotoLightbox from "./PhotoLightbox";
import { LEISURE_PHOTOS } from "./landing-content";
import styles from "./landing.module.css";

export default function HotelLeisure() {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  return (
    <section id="lazer" className={styles.leisure} aria-labelledby="leisure-title">
      <div className={styles.sectionHeading} data-reveal="rise">
        <p className={styles.eyebrow}>Lazer</p>
        <h2 id="leisure-title">Fazer nada. Ou fazer de tudo um pouco.</h2>
        <p>Piscinas, espaço kids, sala de jogos e salas de estar. Dá para passar o dia sem sair do hotel.</p>
      </div>
      <ul className={styles.bento} data-reveal="stagger">
        {LEISURE_PHOTOS.map((photo, index) => (
          <li key={photo.src}>
            <button type="button" onClick={() => setLightboxIndex(index)} aria-label={`Ampliar: ${photo.title}`}>
              <Image src={photo.src} alt={photo.alt} fill sizes={index === 0 ? "(max-width: 860px) 92vw, 50vw" : "(max-width: 860px) 46vw, 25vw"} />
              <span><strong>{photo.title}</strong>{photo.caption}</span>
            </button>
          </li>
        ))}
      </ul>
      <PhotoLightbox photos={LEISURE_PHOTOS} index={lightboxIndex} onIndexChange={setLightboxIndex} label="Fotos do lazer" />
    </section>
  );
}
