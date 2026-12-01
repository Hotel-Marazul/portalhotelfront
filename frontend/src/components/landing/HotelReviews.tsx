import { ArrowUpRight, Star } from "lucide-react";
import SectionLabel from "./SectionLabel";
import { GOOGLE_RATING, GOOGLE_REVIEWS_URL, GUEST_REVIEWS } from "./landing-content";
import styles from "./landing.module.css";

export default function HotelReviews() {
  return (
    <section id="avaliacoes" className={styles.reviews} aria-labelledby="reviews-title">
      <div className={styles.reviewsAside}>
        <SectionLabel index="05">Avaliações</SectionLabel>
        <h2 id="reviews-title">Quem vem, <em>volta</em>.</h2>
        <p className={styles.rating}>
          <strong>{GOOGLE_RATING.score}</strong>
          <span className={styles.stars} aria-hidden="true">{/* 4,3: quatro estrelas cheias e a quinta apagada. */}
            {Array.from({ length: 5 }, (_, index) => <Star key={index} className={index === 4 ? styles.starFaded : undefined} />)}</span>
          <span>{GOOGLE_RATING.count} avaliações no Google</span>
        </p>
        <a className={styles.textLink} href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer">
          Ver todas <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
      <ul className={styles.reviewList}>
        {GUEST_REVIEWS.map(review => (
          <li key={review.name}>
            <blockquote>{review.text}</blockquote>
            <p><strong>{review.name}</strong> · avaliação no Google</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
