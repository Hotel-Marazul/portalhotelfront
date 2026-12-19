"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import { toast } from "../ui/Toast";

/**
 * Abre a Central do WhatsApp na conversa do cliente, achada pelo telefone do cadastro.
 * Se o cliente nunca escreveu, o backend cria a conversa vazia; nada é enviado.
 */
export function useOpenClientWhatsapp() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const open = useCallback(async (clientId: string) => {
    setBusy(true);
    try {
      const response = await apiClient.post<{ conversationId: string }>(`/api/whatsapp/clients/${clientId}/conversation`);
      router.push(`/whatsapp?c=${response.data.conversationId}`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível abrir a conversa no WhatsApp."));
      setBusy(false);
    }
  }, [router]);
  return { open, busy };
}
