import { toast } from "../ui/Toast";
import { deliveryMessage, type DeliveryResult } from "./extrato-data";

/** Depois do check-out: avisa se o extrato saiu pelo WhatsApp ou por que não saiu. */
export function notifyStatementDelivery(result: DeliveryResult | undefined) {
  const message = deliveryMessage(result, "extrato");
  if (!message) return;
  if (message.tone === "success") toast.success(message.text);
  else toast.warning(`${message.text} Reenvie pela reserva.`);
}
