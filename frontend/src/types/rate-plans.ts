export interface RatePlan {
  id: string;
  name: string;
  billingMode: 'daily' | 'package';
  /** Só o pacote tem datas; a diária especial vale em qualquer data. */
  validFrom: string | null;
  validUntil: string | null;
  minimumNights: number;
  /** Diária especial: quando o agente do WhatsApp a cota. Não muda o preço da reserva. */
  festiveFrom?: string | null;
  festiveUntil?: string | null;
  weekendMaxNights?: number | null;
  active: boolean;
  version: number;
  rates: Array<{ categoryId: string; mealPlan: 'breakfast' | 'half_board'; occupancy: 'single' | 'couple'; amount: number }>;
}
