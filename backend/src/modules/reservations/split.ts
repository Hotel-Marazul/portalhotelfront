import { HttpError } from "../../utils/http-error.js";

/** Para onde vai quem muda: outro quarto ou embora do hotel. */
export type SplitDestination = { kind: "room"; roomId: string } | { kind: "leave" };

export interface SplitRequest {
  holderMoves: boolean;
  movingGuestIds: string[];
  destination: SplitDestination;
  /** Titular do lado que fica sem o titular original: um dos acompanhantes desse lado, com cadastro de hóspede. */
  newHolder?: { clientId: string; guestId: string };
}

export interface SplitSide<G> {
  /** null = titular original. */
  newHolder: { clientId: string; guest: G } | null;
  companions: G[];
}

/**
 * Separa os hóspedes da reserva nos dois lados da divisão: quem fica no quarto e quem muda
 * (ou sai, quando `move` é null). O lado sem o titular original ganha um dos próprios acompanhantes como titular.
 */
export function planSplitSides<G extends { id: string }>(
  guests: G[],
  request: SplitRequest,
  originalClientId: string
): { stay: SplitSide<G>; move: SplitSide<G> | null } {
  const ids = new Set(guests.map((guest) => guest.id));
  const moving = new Set(request.movingGuestIds);
  for (const id of moving) {
    if (!ids.has(id)) throw new HttpError(400, "Um dos hóspedes escolhidos não é desta reserva.");
  }
  const movers = guests.filter((guest) => moving.has(guest.id));
  const stayers = guests.filter((guest) => !moving.has(guest.id));
  if (!request.holderMoves && movers.length === 0) throw new HttpError(400, "Escolha quem muda de quarto ou sai do hotel.");
  if (request.holderMoves && stayers.length === 0) throw new HttpError(400, "Alguém precisa continuar no quarto.");

  // Lado que fica sem o titular original (null: nenhum, quando o titular fica e o outro lado vai embora).
  const orphan: "stay" | "move" | null = request.holderMoves ? "stay" : request.destination.kind === "room" ? "move" : null;
  let newHolder: SplitSide<G>["newHolder"] = null;
  if (orphan) {
    if (!request.newHolder) {
      throw new HttpError(400, orphan === "stay"
        ? "Escolha quem fica como titular da reserva de quem continua no quarto."
        : "Escolha quem fica como titular da reserva do outro quarto.");
    }
    const sideGuests = orphan === "stay" ? stayers : movers;
    const guest = sideGuests.find((item) => item.id === request.newHolder!.guestId);
    if (!guest) throw new HttpError(400, "O novo titular precisa ser um dos hóspedes desse quarto.");
    if (request.newHolder.clientId === originalClientId) {
      throw new HttpError(400, "O novo titular precisa ser outra pessoa, não o titular da reserva.");
    }
    newHolder = { clientId: request.newHolder.clientId, guest };
  } else if (request.newHolder) {
    throw new HttpError(400, "Esta divisão não precisa de novo titular.");
  }

  const without = (list: G[]) => (newHolder ? list.filter((guest) => guest.id !== newHolder!.guest.id) : list);
  const stay: SplitSide<G> = { newHolder: orphan === "stay" ? newHolder : null, companions: orphan === "stay" ? without(stayers) : stayers };
  const move: SplitSide<G> | null = request.destination.kind === "room"
    ? { newHolder: orphan === "move" ? newHolder : null, companions: orphan === "move" ? without(movers) : movers }
    : null;
  return { stay, move };
}

/**
 * Status da original e das partes. Pendente e Confirmada passam adiante. Hospedada: com a data
 * até hoje, a original termina e as partes já entram; com data futura, as partes esperam a troca.
 */
export function splitStatuses(originalStatus: string, splitDate: string, today: string): { original: string; parts: string } {
  if (originalStatus === "Pendente" || originalStatus === "Confirmada") return { original: originalStatus, parts: originalStatus };
  if (originalStatus === "EmAndamento") {
    return splitDate <= today
      ? { original: "Concluída", parts: "EmAndamento" }
      : { original: "EmAndamento", parts: "Confirmada" };
  }
  throw new HttpError(409, "Só reservas pendentes, confirmadas ou hospedadas podem ser divididas.");
}
