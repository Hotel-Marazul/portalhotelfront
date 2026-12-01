import Image from "next/image";
import SectionLabel from "./SectionLabel";
import { HOTEL_IMAGES } from "./landing-content";
import styles from "./landing.module.css";

export default function HotelBreakfast() {
  return (
    <section id="cafe-da-manha" className={styles.breakfast} aria-labelledby="breakfast-title">
      <div className={styles.breakfastText}>
        <SectionLabel index="04">Café da manhã</SectionLabel>
        <h2 id="breakfast-title">Bom dia, <em>sem olhar o relógio</em>.</h2>
        <p>Pães, bolos, frutas e frios servidos em buffet no salão do hotel.</p>
        <p className={styles.smallPrint}>Confirme com a recepção o horário e o que está incluído na sua estadia.</p>
      </div>
      <div className={styles.breakfastPhotos}>
        <div className={styles.breakfastMain}>
          <Image src={HOTEL_IMAGES.breakfast} alt="Buffet de café da manhã com frutas, pães, bolos e bebidas"
            fill sizes="(max-width: 860px) 92vw, 40vw" />
        </div>
        <div className={styles.breakfastCake}>
          <Image src={HOTEL_IMAGES.cake} alt="Bolo caseiro com calda no buffet do café da manhã"
            fill sizes="(max-width: 860px) 44vw, 20vw" />
        </div>
        <div className={styles.breakfastRoom}>
          <Image src={HOTEL_IMAGES.restaurant} alt="Salão do café da manhã com mesas e buffet"
            fill sizes="(max-width: 860px) 44vw, 20vw" />
        </div>
      </div>
    </section>
  );
}
