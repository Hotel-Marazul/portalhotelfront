export interface RatePlan {
  id: string;
  name: string;
  billingMode: 'daily' | 'package';
  validFrom: string;
  validUntil: string;
  minimumNights: number;
  active: boolean;
  version: number;
  rates: Array<{ categoryId: string; mealPlan: 'breakfast' | 'half_board'; occupancy: 'single' | 'couple'; amount: number }>;
}
