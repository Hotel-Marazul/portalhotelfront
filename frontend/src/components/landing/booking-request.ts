// Pedido de estadia montado na landing. Não reserva nem cota: só escreve a mensagem
// que a recepção recebe no WhatsApp, com o que ela precisa para cotar.

export const WHATSAPP_NUMBER = "5551982180262";

/** Datas em ISO local (aaaa-mm-dd), como o calendário devolve. */
export type StayRequest = {
  checkIn: string | null;
  checkOut: string | null;
  adults: number;
  /** Uma posição por criança; `null` enquanto a idade não foi escolhida. */
  childAges: (number | null)[];
};

export type StayErrors = { dates?: string; missingAges: number[] };

export const EMPTY_STAY: StayRequest = { checkIn: null, checkOut: null, adults: 2, childAges: [] };

// Os quartos acomodam até 4 pessoas (o 115/116 até 5); acima disso, a mensagem avisa.
export const ROOM_COMFORT_LIMIT = 4;
export const MAX_ADULTS = 10;
export const MAX_CHILDREN = 8;
// Como na tarifa da temporada: criança vai até 11 anos; com 12 ou mais conta como adulto.
export const MAX_CHILD_AGE = 11;

export function whatsappUrl(text: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export function toIsoDate(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromIsoDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatDateBR(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

export function nightsBetween(checkIn: string, checkOut: string) {
  // Meio-dia evita que a troca de horário de verão some ou tire uma hora e arredonde errado.
  const start = Date.UTC(...isoParts(checkIn), 12);
  const end = Date.UTC(...isoParts(checkOut), 12);
  return Math.round((end - start) / 86_400_000);
}

function isoParts(iso: string): [number, number, number] {
  const [year, month, day] = iso.split("-").map(Number);
  return [year, month - 1, day];
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function ageLabel(age: number) {
  return age === 0 ? "menos de 1 ano" : plural(age, "ano", "anos");
}

function joinPortuguese(items: string[]) {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

export function totalGuests(stay: StayRequest) {
  return stay.adults + stay.childAges.length;
}

/** "2 adultos e 1 criança (4 anos)" */
export function describeGuests(stay: StayRequest) {
  const adults = plural(stay.adults, "adulto", "adultos");
  if (stay.childAges.length === 0) return adults;
  const ages = stay.childAges.filter((age): age is number => age !== null);
  let agesText = "";
  if (ages.length > 0) {
    // "4 e 8 anos" quando dá; "menos de 1 ano e 5 anos" ou "1 ano" quando o plural muda.
    const shared = ages.every(age => age > 0) && !(ages.length === 1 && ages[0] === 1);
    agesText = ` (${shared ? `${joinPortuguese(ages.map(String))} anos` : joinPortuguese(ages.map(ageLabel))})`;
  }
  return `${adults} e ${plural(stay.childAges.length, "criança", "crianças")}${agesText}`;
}

export function validateStay(stay: StayRequest, today: string): StayErrors {
  const missingAges = stay.childAges.flatMap((age, index) => (age === null ? [index] : []));
  let dates: string | undefined;
  if (!stay.checkIn || !stay.checkOut) dates = "Escolha a entrada e a saída.";
  else if (stay.checkIn < today) dates = "A entrada já passou.";
  else if (stay.checkOut <= stay.checkIn) dates = "A saída precisa ser depois da entrada.";
  return { dates, missingAges };
}

export function isStayValid(stay: StayRequest, today: string) {
  const errors = validateStay(stay, today);
  return !errors.dates && errors.missingAges.length === 0;
}

/** Mensagem do pedido. Só chame com um pedido válido. */
export function buildStayMessage(stay: StayRequest, roomName?: string) {
  const { checkIn, checkOut } = stay as { checkIn: string; checkOut: string };
  const nights = nightsBetween(checkIn, checkOut);
  const lines = [
    roomName
      ? `Olá! Tenho interesse na acomodação ${roomName} do Hotel Marazul.`
      : "Olá! Gostaria de consultar uma estadia no Hotel Marazul.",
    "",
    `Entrada: ${formatDateBR(checkIn)}`,
    `Saída: ${formatDateBR(checkOut)} (${plural(nights, "noite", "noites")})`,
    `Hóspedes: ${describeGuests(stay)}`,
  ];
  const total = totalGuests(stay);
  if (total > ROOM_COMFORT_LIMIT) lines.push("", `Somos ${total} pessoas; talvez seja preciso mais de um quarto.`);
  lines.push("", "Podem me passar a disponibilidade e os valores?");
  return lines.join("\n");
}

export function getStayRequestUrl(stay: StayRequest) {
  return whatsappUrl(buildStayMessage(stay));
}

/** Link do botão de cada acomodação: leva o pedido quando ele é válido, senão a mensagem de antes. */
export function getRoomReservationUrl(category: string, stay?: StayRequest, today?: string) {
  if (stay && today && isStayValid(stay, today)) return whatsappUrl(buildStayMessage(stay, category));
  return whatsappUrl(`Olá! Tenho interesse na acomodação ${category} do Hotel Marazul. Podemos conversar sobre datas e valores?`);
}
