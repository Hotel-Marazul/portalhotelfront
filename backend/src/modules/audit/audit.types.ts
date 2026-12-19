import type { UserRole } from "../../types/auth.js";

export const AUDIT_ACTIONS = [
  "login_succeeded",
  "login_failed",
  "user_created",
  "user_updated",
  "user_deactivated",
  "user_reactivated",
  "user_password_reset",
  "password_changed",
  "payment_reversed",
  "category_price_changed",
  "pricing_rule_changed",
  "rate_plan_changed",
  "season_created",
  "season_updated",
  "expense_created",
  "expense_updated",
  "expense_voided",
  "consumption_item_changed",
  "client_updated",
  "whatsapp_automatic_reply_added",
  "whatsapp_automatic_reply_removed",
  "hotel_rules_changed"
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type LoginFailureReason = "unknown_email" | "wrong_password" | "inactive";

type Change<T> = { before: T; after: T };
type PriceValue = number | string | boolean | null;

/**
 * O que `details` aceita, por ação. Nenhum formato tem campo para senha, hash, token ou cookie.
 */
export type AuditEvent =
  | FinanceAuditEvent
  | {
      action: "consumption_item_changed";
      target: { type: "consumption_item"; id: string };
      details: { name: string; changes: Record<string, Change<PriceValue>> };
    }
  | {
      action: "client_updated";
      target: { type: "client"; id: string };
      details: { name: string; changes: Record<string, Change<PriceValue>> };
    }
  | { action: "login_succeeded"; target: { type: "user"; id: string } }
  | { action: "login_failed"; target: { type: "user"; id: string } | null; details: { reason: LoginFailureReason } }
  | { action: "user_created"; target: { type: "user"; id: string }; details: { name: string; email: string; role: UserRole } }
  | { action: "user_updated"; target: { type: "user"; id: string }; details: { name?: Change<string>; role?: Change<UserRole> } }
  | { action: "user_deactivated"; target: { type: "user"; id: string }; details: { email: string } }
  | { action: "user_reactivated"; target: { type: "user"; id: string }; details: { email: string } }
  | { action: "user_password_reset"; target: { type: "user"; id: string }; details: { email: string } }
  | { action: "password_changed"; target: { type: "user"; id: string } }
  | {
      action: "payment_reversed";
      target: { type: "reservation"; id: string };
      details: { paymentId: string; amount: number; method: string; reason: string };
    }
  | {
      action: "category_price_changed";
      target: { type: "category"; id: string };
      details: { name: string; changes: Record<string, Change<PriceValue>> };
    }
  | {
      action: "pricing_rule_changed";
      target: { type: "pricing_rule"; id: string };
      details: { label: string; changes: Record<string, Change<PriceValue>> };
    }
  | { action: "hotel_rules_changed"; target: null; details: { before: string[]; after: string[] } }
  | {
      action: "whatsapp_automatic_reply_added" | "whatsapp_automatic_reply_removed";
      target: { type: "whatsapp_automatic_reply"; id: string };
      details: { preview: string };
    }
  | {
      action: "rate_plan_changed";
      target: { type: "rate_plan"; id: string };
      details: { name: string; changes: Record<string, Change<PriceValue>> };
    };

export type SeasonFields = { name: string; startsOn: string; endsOn: string };

export type FinanceAuditEvent =
  | { action: "season_created"; target: { type: "season"; id: string }; details: SeasonFields }
  | {
      action: "season_updated";
      target: { type: "season"; id: string };
      details: { name: string; changes: Record<string, Change<PriceValue>> };
    }
  | {
      action: "expense_created";
      target: { type: "expense"; id: string };
      details: { supplier: string; category: string; amount: number; dueDate: string; season: string };
    }
  | {
      action: "expense_updated";
      target: { type: "expense"; id: string };
      details: { supplier: string; changes: Record<string, Change<PriceValue>> };
    }
  | {
      action: "expense_voided";
      target: { type: "expense"; id: string };
      details: { supplier: string; amount: number; reason: string };
    };

/** Quem fez e de onde. Num login que falhou, `email` é o e-mail digitado. */
export interface AuditActor {
  userId: string | null;
  email: string | null;
  ip: string | null;
  userAgent: string | null;
}
