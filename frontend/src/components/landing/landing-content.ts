export const WHATSAPP_RESERVATION_URL =
  "https://wa.me/5551982180262?text=" +
  encodeURIComponent("Olá! Gostaria de planejar uma estadia no Hotel Marazul. Podem me ajudar com as datas e acomodações?");

export function getRoomReservationUrl(category: string) {
  return "https://wa.me/5551982180262?text=" + encodeURIComponent(
    `Olá! Tenho interesse na acomodação ${category} do Hotel Marazul. Podemos conversar sobre datas e valores?`
  );
}

export type HotelPhoto = { src: string; alt: string; caption?: string };

const site = (file: string) => `/hotel/site/${file}`;

export const HOTEL_IMAGES = {
  pool: "/hotel/tratadas/piscina-v2.jpg",
  arrival: "/hotel/tratadas/chegada-sem-placa-v2.jpg",
  breakfast: "/hotel/tratadas/cafe-da-manha-sem-marca.jpg",
  restaurant: "/hotel/tratadas/restaurante-sem-marca.jpg",
  cake: site("cafe-bolo.jpg"),
};

export const LANDING_NAVIGATION = [
  { label: "O hotel", href: "#o-hotel" },
  { label: "Acomodações", href: "#acomodacoes" },
  { label: "Lazer", href: "#lazer" },
  { label: "Café da manhã", href: "#cafe-da-manha" },
  { label: "Avaliações", href: "#avaliacoes" },
  { label: "Localização", href: "#contato" },
];

export const LEISURE_PHOTOS: (HotelPhoto & { title: string })[] = [
  { src: site("piscina.jpg"), title: "Piscinas", caption: "Adulto e infantil, com espreguiçadeiras e guarda-sóis.", alt: "Piscina do Hotel Marazul sob céu azul, com guarda-sóis e espreguiçadeiras" },
  { src: site("espaco-kids.jpg"), title: "Espaço kids", caption: "Piscina de bolinhas, balanço e brinquedos.", alt: "Espaço kids com piscina de bolinhas, balanço e brinquedos" },
  { src: "/hotel/tratadas/sala-de-jogos.jpg", title: "Sala de jogos", caption: "Sinuca, pebolim e tênis de mesa.", alt: "Sala de jogos com mesas de sinuca, tênis de mesa e pebolim" },
  { src: "/hotel/tratadas/lobby.jpg", title: "Sala de estar", caption: "Sofás e poltronas para a conversa depois da praia.", alt: "Sala de estar com sofás, poltronas e plantas" },
  { src: site("piscina-escada.jpg"), title: "Água azulzinha", caption: "Um mergulho no meio da tarde.", alt: "Escada e degraus da piscina com azulejos azuis" },
  { src: site("espaco-kids-2.jpg"), title: "Brincar junto", caption: "Cantinho das crianças ao lado da sala de estar.", alt: "Espaço kids com gangorras, mesinhas e tapete colorido" },
];

export const HOTEL_HIGHLIGHTS = [
  { title: "3 quadras do mar", text: "Na Avenida Aimoré, a principal de Curumim." },
  { title: "Piscinas", text: "Adulto e infantil, no pátio interno." },
  { title: "Café da manhã", text: "Servido no salão do hotel." },
  { title: "Wi-Fi", text: "Em todo o hotel." },
];

export type Accommodation = {
  name: string;
  summary: string;
  description: string;
  details: string[];
  photos: HotelPhoto[];
};

// A primeira foto de cada quarto é a versão tratada que a landing já usava; as demais vêm de /hotel/site.
const roomPhotos = (prefix: string, count: number, alts: string[], cover?: string): HotelPhoto[] =>
  Array.from({ length: count }, (_, index) => ({
    src: index === 0 && cover ? cover : site(`${prefix}-${index + 1}.jpg`),
    alt: alts[index],
  }));

export const ACCOMMODATIONS: Accommodation[] = [
  {
    name: "Super Luxo",
    summary: "Dois ambientes · cama king",
    description: "O mais espaçoso do hotel. Dois ambientes com piso de madeira, janelões e sacada para a avenida ou para a rua lateral.",
    details: ["Dois ambientes", "Cama king box", "Camas auxiliares para duas pessoas", "Ar-condicionado split", "TV e frigobar", "Sacada"],
    photos: roomPhotos("super-luxo", 7, [
      "Quarto Super Luxo com cama de casal, guarda-roupa e janelão",
      "Cama king do Super Luxo com cabeceira de madeira",
      "Segundo ambiente do Super Luxo com cama de solteiro",
      "Segundo ambiente do Super Luxo com sacada",
      "Sacada do Super Luxo com vista para a Avenida Aimoré",
      "Sacada do Super Luxo voltada para a rua lateral",
      "Banheiro do Super Luxo com box de vidro",
    ], "/hotel/tratadas/apartamento-super-luxo.jpg"),
  },
  {
    name: "Luxo",
    summary: "Dois ambientes · cama queen",
    description: "Quarto com cama queen e uma sala separada com sofá-cama. A sacada fica de frente para a avenida ou para a piscina.",
    details: ["Dois ambientes", "Cama queen", "Sofá-cama para uma pessoa", "Ar-condicionado split", "Ventilador de teto na sala", "TV e frigobar", "Sacada"],
    photos: roomPhotos("luxo", 7, [
      "Quarto Luxo com cama queen e janela",
      "Cama queen do Luxo com ar-condicionado e guarda-roupa",
      "Sala do Luxo com sofá-cama e frigobar",
      "Entrada da sala do apartamento Luxo",
      "Sacada do Luxo com vista para as piscinas",
      "Sacada do Luxo voltada para a avenida",
      "Banheiro do apartamento Luxo",
    ], "/hotel/tratadas/apartamento-luxo.jpg"),
  },
  {
    name: "Standard",
    summary: "Um ambiente · frente piscina",
    description: "Um ambiente com cama de casal e cama de solteiro, e sacada de frente para a piscina.",
    details: ["Um ambiente", "Cama de casal e cama de solteiro", "Ar-condicionado split", "TV e frigobar", "Sacada frente piscina"],
    photos: roomPhotos("standard", 4, [
      "Apartamento Standard com cama de casal e cama de solteiro",
      "Standard com TV, frigobar e porta para a sacada",
      "Banheiro do apartamento Standard",
      "Sacada do Standard com vista para a piscina",
    ], "/hotel/tratadas/apartamento-standard.jpg"),
  },
  {
    name: "Simples",
    summary: "Um ambiente · área interna",
    description: "Prático para famílias: cama de casal e beliche, na área interna do hotel. Há opções com ou sem sacada conjugada.",
    details: ["Um ambiente", "Cama de casal e beliche", "Ar-condicionado de janela", "Ventilador de teto", "TV e frigobar", "Com ou sem sacada"],
    photos: [
      ...roomPhotos("simples", 6, [
        "Apartamento Simples com beliche e cama de casal",
        "Simples com beliche, cama de casal e guarda-roupa",
        "Simples visto da porta, com ventilador de teto",
        "Simples com TV e porta para a sacada",
        "Banheiro do apartamento Simples",
        "Sacada do apartamento Simples",
      ], "/hotel/tratadas/apartamento-simples.jpg"),
      ...roomPhotos("simples-sacada", 3, [
        "Simples com sacada conjugada, com cama de casal e cama de solteiro",
        "Simples com sacada conjugada, visto da porta",
        "Sacada conjugada entre dois apartamentos Simples",
      ]).map(photo => ({ ...photo, caption: "Com sacada conjugada" })),
    ],
  },
];

// Nota e trechos copiados do Google Maps em 2026-10-29; conferir de tempos em tempos.
export const GOOGLE_REVIEWS_URL = "https://maps.google.com/?cid=3893630669646209356";
export const GOOGLE_RATING = { score: "4,3", count: 200 };

export const GUEST_REVIEWS = [
  { name: "Maria Regina R.", when: "2 anos atrás", text: "Há mais de 20 anos frequento o hotel! A cada ano tem melhorias no sentido de atender às demandas e sugestões dos clientes." },
  { name: "Camila R.", when: "2 anos atrás", text: "A simpatia desde o primeiro contato é de se admirar, impossível não se sentir acolhido." },
  { name: "Rafaela A.", when: "2 anos atrás", text: "Terceiro veraneio aqui e continuarei voltando! Equipe proprietária atenciosa, quartos ótimos." },
  { name: "Brenda", when: "7 meses atrás", text: "Café da manhã é muito bom com muita variedade, a piscina é ótima, sempre bem limpa e organizada." },
];
