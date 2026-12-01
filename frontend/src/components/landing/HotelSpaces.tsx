"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Expand } from "lucide-react";
import PhotoLightbox from "./PhotoLightbox";
import SectionLabel from "./SectionLabel";
import { ACCOMMODATIONS, type Accommodation } from "./landing-content";
import { getRoomReservationUrl, type StayRequest } from "./booking-request";
import styles from "./landing.module.css";

type StayProps = { stay: StayRequest; today: string | null };

export default function HotelSpaces({ stay, today }: StayProps) {
  return (
    <section id="acomodacoes" className={styles.rooms} aria-labelledby="rooms-title">
      <div className={styles.sectionHeading}>
        <SectionLabel index="02">Acomodações</SectionLabel>
        <h2 id="rooms-title">Quatro jeitos de <em>ficar</em>.</h2>
        <p>Do apartamento prático para a família ao Super Luxo com dois ambientes. Deslize as fotos de cada um.</p>
      </div>
      <ul className={styles.roomGrid}>
        {ACCOMMODATIONS.map(room => <RoomCard key={room.name} room={room} stay={stay} today={today} />)}
      </ul>
    </section>
  );
}

function RoomCard({ room, stay, today }: StayProps & { room: Accommodation }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const count = room.photos.length;

  // O carrossel é rolagem nativa com encaixe: o dedo arrasta a foto 1:1 e o impulso é do próprio navegador.
  const goTo = (index: number, instant = false) => {
    const track = trackRef.current;
    if (!track) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: index * track.clientWidth, behavior: instant || reduce ? "auto" : "smooth" });
  };

  return (
    <li className={styles.roomCard}>
      <div className={styles.carousel}>
        <div ref={trackRef} className={styles.track} tabIndex={0} role="group" aria-roledescription="carrossel"
          aria-label={`Fotos do ${room.name}`}
          onScroll={event => {
            const track = event.currentTarget;
            const index = Math.round(track.scrollLeft / track.clientWidth);
            if (index !== photoIndex) setPhotoIndex(index);
          }}>
          {room.photos.map((photo, index) => (
            <div key={photo.src} className={styles.slide} role="group" aria-roledescription="foto" aria-label={`${index + 1} de ${count}`}>
              <Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 860px) 92vw, 620px" />
              {photo.caption && <span className={styles.photoTag}>{photo.caption}</span>}
            </div>
          ))}
        </div>
        <button type="button" className={styles.expandButton} aria-label={`Ampliar fotos do ${room.name}`}
          onClick={() => setLightboxIndex(photoIndex)}><Expand aria-hidden="true" /></button>
        <div className={styles.carouselControls}>
          <button type="button" aria-label="Foto anterior" disabled={photoIndex === 0} onClick={() => goTo(photoIndex - 1)}><ChevronLeft aria-hidden="true" /></button>
          <span aria-live="polite">{photoIndex + 1} / {count}</span>
          <button type="button" aria-label="Próxima foto" disabled={photoIndex === count - 1} onClick={() => goTo(photoIndex + 1)}><ChevronRight aria-hidden="true" /></button>
        </div>
      </div>
      <div className={styles.roomBody}>
        <p className={styles.roomSummary}>{room.summary}</p>
        <h3>{room.name}</h3>
        <p>{room.description}</p>
        <ul className={styles.roomDetails}>
          {room.details.map(detail => <li key={detail}><Check aria-hidden="true" />{detail}</li>)}
        </ul>
        <a className={styles.textLink} href={getRoomReservationUrl(room.name, stay, today ?? undefined)} target="_blank" rel="noopener noreferrer">
          Consultar o {room.name} <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
      {/* Fechar a ampliação deixa o carrossel na foto em que a pessoa parou, sem animar. */}
      <PhotoLightbox photos={room.photos} index={lightboxIndex} onIndexChange={setLightboxIndex}
        onClose={last => goTo(last, true)} label={`Fotos do apartamento ${room.name}`} />
    </li>
  );
}
