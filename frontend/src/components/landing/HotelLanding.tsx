"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Clock, MapPin, Menu, X } from "lucide-react";
import WhatsappIcon from "./WhatsappIcon";
import HotelLogo from "../layout/HotelLogo";
import { GOOGLE_RATING, HOTEL_HIGHLIGHTS, HOTEL_IMAGES, LANDING_NAVIGATION, WHATSAPP_RESERVATION_URL } from "./landing-content";
import HotelSpaces from "./HotelSpaces";
import HotelBreakfast from "./HotelBreakfast";
import HotelLeisure from "./HotelLeisure";
import HotelReviews from "./HotelReviews";
import { fraunces } from "../../styles/fonts";
import styles from "./landing.module.css";

const MAP_URL = "https://www.google.com/maps/search/?api=1&query=Hotel+Marazul+Avenida+Aimor%C3%A9+250+Curumim";

export default function HotelLanding() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // O botão flutuante só aparece quando o "Consultar datas" da abertura sai da tela: um pedido de ação por vez.
  const [pastHero, setPastHero] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > 24);
      const hero = heroRef.current;
      setPastHero(!!hero && hero.getBoundingClientRect().bottom < 80);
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
          <WhatsappIcon aria-hidden="true" /><span>Reservar<span className={styles.longLabel}> pelo WhatsApp</span></span>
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
            <p className={styles.heroLocation}><MapPin aria-hidden="true" />Curumim · Litoral Norte gaúcho</p>
            <h1 id="hero-title">Há 30 anos, o verão das famílias em Curumim.</h1>
            <p className={styles.heroSubtitle}>Piscinas, espaço kids e café da manhã, a três quadras do mar.</p>
            <div className={styles.heroActions}>
              <a className={styles.primaryButton} href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer">
                <WhatsappIcon aria-hidden="true" />Consultar datas
              </a>
              <a className={styles.ghostButton} href="#acomodacoes">Ver acomodações <ArrowRight aria-hidden="true" /></a>
            </div>
          </div>
        </section>
        <ul className={styles.highlights} aria-label="Destaques do hotel">
          {HOTEL_HIGHLIGHTS.map(item => <li key={item.title}><strong>{item.title}</strong><span>{item.text}</span></li>)}
        </ul>
        <section className={styles.intro} id="o-hotel" aria-labelledby="intro-title">
          <div className={styles.introText}>
            <p className={styles.eyebrow}>O hotel</p>
            <h2 id="intro-title">Um hotel de família, atendido pelos donos.</h2>
            <p>Quem recebe você no Marazul é a família dos donos. Muitos hóspedes voltam todo verão, na mesma época, há muitos anos.</p>
            <p>Enquanto as crianças se dividem entre a piscina infantil e o espaço kids, os adultos ficam na beira da piscina. O mar fica a três quadras do hotel.</p>
            <dl className={styles.introStats}>
              <div><dt>{GOOGLE_RATING.score} no Google</dt><dd>{GOOGLE_RATING.count} avaliações de hóspedes</dd></div>
              <div><dt>21 verões</dt><dd>de uma hóspede que sempre volta</dd></div>
            </dl>
            <a className={styles.textLink} href="#acomodacoes">Escolha o seu quarto <ArrowRight aria-hidden="true" /></a>
          </div>
          <figure className={styles.introPhoto}>
            <div>
              <Image src={HOTEL_IMAGES.arrival} alt="Fachada e entrada do Hotel Marazul na Avenida Aimoré" fill sizes="(max-width: 860px) 92vw, 52vw" />
            </div>
            <figcaption>Av. Aimoré, 250. Pode chegar.</figcaption>
          </figure>
        </section>
        <HotelSpaces />
        <HotelLeisure />
        <HotelBreakfast />
        <HotelReviews />
        <section className={styles.contact} id="contato" aria-labelledby="contact-title">
          <div className={styles.contactCard}>
            <div>
              <p className={styles.eyebrow}>Localização</p>
              <h2 id="contact-title">Um endereço para guardar.</h2>
              <address>Avenida Aimoré, 250<br />Curumim, Capão da Canoa — RS</address>
              <p>A três quadras da praia.</p>
              <a className={styles.textLink} href={MAP_URL} target="_blank" rel="noopener noreferrer">Abrir no mapa <ArrowRight aria-hidden="true" /></a>
            </div>
            <dl className={styles.contactHours}>
              <div><dt><Clock aria-hidden="true" />Check-in</dt><dd>a partir das 14h</dd></div>
              <div><dt><Clock aria-hidden="true" />Check-out</dt><dd>até as 12h</dd></div>
            </dl>
          </div>
          <div className={styles.contactInvitation}>
            <h3>Vamos combinar seus dias por aqui?</h3>
            <p>Consulte datas, acomodações e valores com a nossa equipe.</p>
            <a className={styles.primaryButton} href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer">
              <WhatsappIcon aria-hidden="true" />Conversar no WhatsApp
            </a>
            <a className={styles.phone} href="tel:+5551982180262">(51) 9 8218-0262</a>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <Link href="/" className={styles.footerLogo} aria-label="Hotel Marazul, início"><HotelLogo /></Link>
        <nav aria-label="Links do rodapé">{LANDING_NAVIGATION.map(item => <a key={item.href} href={item.href}>{item.label}</a>)}</nav>
        <div className={styles.footerBase}><span>Hotel Marazul · Curumim, RS</span><Link href="/login">Acesso da equipe</Link></div>
      </footer>
      <a className={styles.floatingWhatsapp} href={WHATSAPP_RESERVATION_URL} target="_blank" rel="noopener noreferrer"
        aria-label="Conversar no WhatsApp" data-visible={pastHero}><WhatsappIcon aria-hidden="true" /></a>
    </div>
  );
}
