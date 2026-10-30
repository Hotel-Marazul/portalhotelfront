import { ArrowRight, Star } from "lucide-react";
import { GOOGLE_RATING, GOOGLE_REVIEWS_URL, GUEST_REVIEWS } from "./landing-content";
import styles from "./landing.module.css";

export default function HotelReviews() {
  return (
    <section id="avaliacoes" className={styles.reviews} aria-labelledby="reviews-title">
      <div className={styles.sectionHeading} data-reveal="rise">
        <p className={styles.eyebrow}>Avaliações</p>
        <h2 id="reviews-title">Quem vem, volta.</h2>
        <p className={styles.rating}>
          <strong>{GOOGLE_RATING.score}</strong>
          <span aria-hidden="true">{/* 4,3: quatro estrelas cheias e a quinta apagada. */}
            {Array.from({ length: 5 }, (_, index) => <Star key={index} className={index === 4 ? styles.starFaded : undefined} />)}</span>
          {GOOGLE_RATING.count} avaliações no Google
        </p>
      </div>
      <ul className={styles.reviewList} data-reveal="stagger">
        {GUEST_REVIEWS.map(review => (
          <li key={review.name}>
            <blockquote>“{review.text}”</blockquote>
            <p><strong>{review.name}</strong> · {review.when} no Google</p>
          </li>
        ))}
      </ul>
      <a className={styles.textLink} href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer">
        Ver todas as avaliações <ArrowRight aria-hidden="true" />
      </a>
    </section>
  );
}
