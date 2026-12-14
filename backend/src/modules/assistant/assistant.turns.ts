import type { UserRole } from "../../types/auth.js";
import type { AssistantCard } from "./assistant.contract.js";

// Perguntas em andamento. O token das ferramentas só vale enquanto a pergunta dele
// está aqui; os cartões guardados viram a parte estruturada da resposta.
export const MAX_TOOL_CALLS_PER_TURN = 6;

export interface AssistantTurn {
  id: string; userId: string; role: UserRole; today: string;
  reservationId?: string; calls: string[]; cards: AssistantCard[];
}

const turns = new Map<string, AssistantTurn>();

export function beginTurn(turn: Omit<AssistantTurn, "calls" | "cards">): AssistantTurn {
  const value = { ...turn, calls: [], cards: [] };
  turns.set(turn.id, value);
  return value;
}
export function activeTurn(id: string) { return turns.get(id); }
export function endTurn(id: string) { turns.delete(id); }
