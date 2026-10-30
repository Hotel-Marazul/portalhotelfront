"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Expand } from "lucide-react";
import WhatsappIcon from "./WhatsappIcon";
import PhotoLightbox from "./PhotoLightbox";
import { ACCOMMODATIONS, getRoomReservationUrl, type Accommodation } from "./landing-content";
import styles from "./landing.module.css";

export default function HotelSpaces() {
  const [roomIndex, setRoomIndex] = useState(0);
  const room = ACCOMMODATIONS[roomIndex];

  return (
    <section id="acomodacoes" className={styles.rooms} aria-labelledby="rooms-title">
      <div className={styles.sectionHeading} data-reveal="rise">
        <p className={styles.eyebrow}>Acomodações</p>
        <h2 id="rooms-title">Quatro jeitos de ficar.</h2>
        <p>Do apartamento prático para a família ao Super Luxo com dois ambientes. Veja as fotos de cada um.</p>
      </div>
      <div className={styles.roomTabs} data-reveal="rise" role="group" aria-label="Escolha uma categoria de acomodação">
        {ACCOMMODATIONS.map((item, index) => (
          <button type="button" key={item.name} aria-pressed={roomIndex === index}
            aria-controls="room-details" onClick={() => setRoomIndex(index)}>
            <strong>{item.name}</strong><span>{item.summary}</span>
          </button>
        ))}
      </div>
      {/* key: trocar de categoria reinicia a galeria na primeira foto. */}
      <RoomPanel key={room.name} room={room} />
    </section>
  );
}

function RoomPanel({ room }: { room: Accommodation }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const photo = room.photos[photoIndex];
  const step = (delta: number) => setPhotoIndex(index => (index + delta + room.photos.length) % room.photos.length);

  return (
    <div className={styles.roomPanel} id="room-details">
      <div className={styles.roomGallery}>
        <div className={styles.roomPhoto}>
          <Image key={photo.src} className={styles.photoTransition} src={photo.src} alt={photo.alt}
            fill sizes="(max-width: 860px) 92vw, 62vw" />
          {photo.caption && <span className={styles.photoTag}>{photo.caption}</span>}
          <button type="button" className={styles.expandButton} aria-label={`Ampliar foto de ${room.name}`}
            onClick={() => setLightboxIndex(photoIndex)}><Expand aria-hidden="true" /></button>
          <div className={styles.photoArrows}>
            <button type="button" aria-label="Foto anterior" onClick={() => step(-1)}><ArrowLeft aria-hidden="true" /></button>
            <span aria-live="polite">{photoIndex + 1} / {room.photos.length}</span>
            <button type="button" aria-label="Próxima foto" onClick={() => step(1)}><ArrowRight aria-hidden="true" /></button>
          </div>
        </div>
        <div className={styles.thumbs} role="group" aria-label={`Fotos do ${room.name}`}>
          {room.photos.map((item, index) => (
            <button type="button" key={item.src} aria-pressed={photoIndex === index}
              aria-label={`Foto ${index + 1}: ${item.alt}`} onClick={() => setPhotoIndex(index)}>
              <Image src={item.src} alt="" fill sizes="120px" />
            </button>
          ))}
        </div>
      </div>
      <div className={styles.roomInfo}>
        <h3>{room.name}</h3>
        <p>{room.description}</p>
        <ul>{room.details.map(detail => <li key={detail}><Check aria-hidden="true" />{detail}</li>)}</ul>
        <a className={styles.primaryButton} href={getRoomReservationUrl(room.name)} target="_blank" rel="noopener noreferrer">
          <WhatsappIcon aria-hidden="true" />Consultar o {room.name}
        </a>
        <span className={styles.smallPrint}>Datas e valores direto com a recepção.</span>
      </div>
      <PhotoLightbox photos={room.photos} index={lightboxIndex} onIndexChange={setLightboxIndex}
        label={`Fotos do apartamento ${room.name}`} />
    </div>
  );
}
