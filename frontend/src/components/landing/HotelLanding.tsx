"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import WhatsappIcon from "./WhatsappIcon";
import HotelLogo from "../layout/HotelLogo";
import { GOOGLE_RATING, HOTEL_HIGHLIGHTS, HOTEL_IMAGES, LANDING_NAVIGATION, WHATSAPP_RESERVATION_URL } from "./landing-content";
import { EMPTY_STAY, toIsoDate, type StayRequest } from "./booking-request";
import BookingBar from "./BookingBar";
import SectionLabel from "./SectionLabel";
import HotelSpaces from "./HotelSpaces";
import HotelBreakfast from "./HotelBreakfast";
import HotelLeisure from "./HotelLeisure";
import HotelReviews from "./HotelReviews";
import { fraunces } from "../../styles/fonts";
import styles from "./landing.module.css";

const MAP_URL = "https://www.google.com/maps/search/?api=1&query=Hotel+Marazul+Avenida+Aimor%C3%A9+250+Curumim";
const PHONE_LABEL = "(51) 9 8218-0262";
const PHONE_HREF = "tel:+5551982180262";
const LOCATION_MAP = "/hotel/mapa/curumim.jpg";

// "Hoje" vem do navegador: a página é gerada no build e a data do build já passou.
const noSubscription = () => () => {};
function useToday() {
  return useSyncExternalStore(noSubscription, () => toIsoDate(new Date()), () => null);
}

export default function HotelLanding() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // O botão flutuante só aparece quando a barra de datas sai da tela: um pedido de ação por vez.
  const [pastBooking, setPastBooking] = useState(false);
  const [stay, setStay] = useState<StayRequest>(EMPTY_STAY);
  const today = useToday();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > 24);
      const hero = heroRef.current;
      setPastBooking(!!hero && hero.getBoundingClientRect().bottom < -40);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  const closeMenu = () => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  };

  return (
    <div className={`${styles.landing} ${fraunces.variable}`}>
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <header className={styles.header} data-scrolled={scrolled || menuOpen} onKeyDown={event => {
        if (event.key === "Escape" && menuOpen) closeMenu();
      }}>
        <Link href="/" className={styles.logo} aria-label="Hotel Marazul, início"><HotelLogo /></Link>
        <nav className={styles.navigation} aria-label="Navegação do hotel" id="hotel-navigation" data-open={menuOpen}>
          {LANDING_NAVIGATION.map(item => <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>{item.label}</a>)}
        </nav>
        <a className={styles.headerBooking} href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer">
          <WhatsappIcon aria-hidden="true" />Reservar
        </a>
        <button type="button" ref={menuButtonRef} className={styles.menuButton}
          aria-expanded={menuOpen} aria-controls="hotel-navigation" aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
          onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}</button>
      </header>
      <main id="conteudo" tabIndex={-1}>
        <section ref={heroRef} className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroMedia}>
            <Image src={HOTEL_IMAGES.pool} alt="Piscina adulto e piscina infantil no pátio do Hotel Marazul"
              fill preload sizes="100vw" />
          </div>
          <div className={styles.heroContent}>
            <p className={styles.heroLocation}>Curumim · Litoral Norte gaúcho</p>
            <h1 id="hero-title">Há 30 anos, o verão das <em>famílias</em> em Curumim.</h1>
            <p className={styles.heroSubtitle}>Piscinas, espaço kids e café da manhã, a três quadras do mar.</p>
          </div>
        </section>
        <BookingBar stay={stay} onChange={setStay} today={today} />
        <ul className={styles.highlights} aria-label="Destaques do hotel">
          {HOTEL_HIGHLIGHTS.map(item => <li key={item.title}><strong>{item.title}</strong><span>{item.text}</span></li>)}
        </ul>
        <section className={styles.intro} id="o-hotel" aria-labelledby="intro-title">
          <div className={styles.introText}>
            <SectionLabel index="01">O hotel</SectionLabel>
            <h2 id="intro-title">Um hotel de família, <em>atendido pelos donos</em>.</h2>
            <p>Quem recebe você no Marazul é a família dos donos. Muitos hóspedes voltam todo verão, na mesma época, há muitos anos.</p>
            <p>Enquanto as crianças se dividem entre a piscina infantil e o espaço kids, os adultos ficam na beira da piscina. O mar fica a três quadras do hotel.</p>
            <dl className={styles.introStats}>
              <div><dt>{GOOGLE_RATING.score}</dt><dd>no Google, em {GOOGLE_RATING.count} avaliações</dd></div>
              <div><dt>21</dt><dd>verões de uma hóspede que sempre volta</dd></div>
            </dl>
          </div>
          <figure className={styles.introPhoto}>
            <div>
              <Image src={HOTEL_IMAGES.arrival} alt="Fachada e entrada do Hotel Marazul na Avenida Aimoré" fill sizes="(max-width: 860px) 92vw, 46vw" />
            </div>
            <figcaption>Avenida Aimoré, 250 — Curumim</figcaption>
          </figure>
        </section>
        <HotelSpaces stay={stay} today={today} />
        <HotelLeisure />
        <HotelBreakfast />
        <HotelReviews />
        <section className={styles.contact} id="contato" aria-labelledby="contact-title">
          <div className={styles.contactText}>
            <SectionLabel index="06">Localização</SectionLabel>
            <h2 id="contact-title">Um endereço para <em>guardar</em>.</h2>
            <address>Avenida Aimoré, 250<br />Curumim, Capão da Canoa — RS</address>
            <p>A três quadras da praia, na avenida principal de Curumim.</p>
            <dl className={styles.contactFacts}>
              <div><dt>Check-in</dt><dd>a partir das 14h</dd></div>
              <div><dt>Check-out</dt><dd>até as 12h</dd></div>
              <div><dt>Telefone</dt><dd><a href={PHONE_HREF}>{PHONE_LABEL}</a></dd></div>
              <div><dt>WhatsApp</dt><dd><a href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer">Conversar com a recepção</a></dd></div>
            </dl>
          </div>
          <figure className={styles.mapFigure}>
            {/* Imagem pronta (scripts/landing-map/render-map.py): o site não carrega mapa de terceiros. */}
            <a className={styles.map} href={MAP_URL} target="_blank" rel="noopener noreferrer"
              aria-label="Abrir o Hotel Marazul no Google Maps">
              <Image src={LOCATION_MAP} fill sizes="(max-width: 860px) 92vw, 50vw"
                alt="Mapa de Curumim: o Hotel Marazul fica na Avenida Aimoré, a três quadras da praia" />
              {/* Av. Aimoré do hotel até a areia, nas coordenadas do recorte (900 × 675). */}
              <svg className={styles.mapRoute} viewBox="0 0 900 675" aria-hidden="true">
                <path d="M287 316 L586 438" />
              </svg>
              <span className={styles.mapDistance} aria-hidden="true">3 quadras até o mar</span>
              <span className={styles.mapPin} aria-hidden="true"><span>Hotel Marazul</span></span>
              <span className={styles.mapOpen} aria-hidden="true">Abrir no mapa <ArrowUpRight /></span>
            </a>
            {/* Crédito exigido pela licença do OpenStreetMap: pequeno, no canto, fora do link do mapa. */}
            <a className={styles.mapCredit} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
          </figure>
        </section>
        <section className={styles.closing} aria-labelledby="closing-title">
          <h2 id="closing-title">Vamos combinar <em>seus dias</em> por aqui?</h2>
          <p>Consulte datas, acomodações e valores direto com a nossa equipe.</p>
          <div className={styles.closingActions}>
            <a className={`${styles.primaryButton} ${styles.lightButton}`} href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer">
              <WhatsappIcon aria-hidden="true" />Conversar no WhatsApp
            </a>
            <a className={styles.closingPhone} href={PHONE_HREF}>ou ligue {PHONE_LABEL}</a>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerGrid}>
          <div className={styles.footerBrand}>
            <Link href="/" className={styles.footerLogo} aria-label="Hotel Marazul, início"><HotelLogo /></Link>
            <p>Há 30 anos recebendo famílias em Curumim.</p>
          </div>
          <div>
            <h3>Endereço</h3>
            <address>Avenida Aimoré, 250<br />Curumim, Capão da Canoa — RS</address>
          </div>
          <div>
            <h3>Contato</h3>
            <a href={PHONE_HREF}>{PHONE_LABEL}</a>
            <a href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </div>
          <nav aria-label="Links do rodapé">
            <h3>O hotel</h3>
            {LANDING_NAVIGATION.map(item => <a key={item.href} href={item.href}>{item.label}</a>)}
          </nav>
        </div>
        <div className={styles.footerBase}><span>Hotel Marazul · Curumim, RS</span><Link href="/login">Acesso da equipe</Link></div>
      </footer>
      <a className={styles.floatingWhatsapp} href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer"
        aria-label="Conversar no WhatsApp" data-visible={pastBooking}><WhatsappIcon aria-hidden="true" /></a>
    </div>
  );
}
