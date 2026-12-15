import { query } from "../../db/client.js";
import type { TriageAgentMessage } from "./agents-client.js";

const MAX_MESSAGES = 100;
const MAX_CHARACTERS = 8_000;
const MAX_MESSAGE_CHARACTERS = 2_000;

function redactPaymentIdentifiers(text: string): string {
  if (/\b(?:chave\s*(?:do\s*)?pix|dados\s+banc[aá]rios|ag[eê]ncia\s*[:\d]|conta\s*(?:corrente|poupan[çc]a)\s*[:\d]|cart[aã]o\s*(?:de\s*)?(?:cr[eé]dito|d[eé]bito))\b/i.test(text)) {
    return "[Dados de pagamento omitidos]";
  }
  return text
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[CNPJ omitido]")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[CPF omitido]");
}

// Entrada da consulta: mais recente primeiro. A IA recebe um trecho contínuo
// em ordem cronológica para não separar uma proposta da resposta do hóspede.
export function selectAiConversationMessages(newestFirst: TriageAgentMessage[], characterLimit = MAX_CHARACTERS): TriageAgentMessage[] {
  const selected: TriageAgentMessage[] = [];
  let characters = 0;
  for (const message of newestFirst.slice(0, MAX_MESSAGES)) {
    const rawText = redactPaymentIdentifiers(message.text ?? "");
    const text = rawText.length > MAX_MESSAGE_CHARACTERS
      ? `${rawText.slice(0, MAX_MESSAGE_CHARACTERS - 1)}…`
      : rawText;
    if (characters + text.length > characterLimit) break;
    characters += text.length;
    selected.push({ ...message, text });
  }
  return selected.reverse();
}

// Preserve the recent exchange, with an older booking window when the request
// would otherwise fall outside the model budget. Never imply the windows touch.
export function selectAiReadingMessages(newestFirst: TriageAgentMessage[]): TriageAgentMessage[] {
  const recent = selectAiConversationMessages(newestFirst.slice(0, MAX_MESSAGES - 13), 4_000);
  const recentStart = recent.length;
  const anchor = newestFirst.findIndex((message, index) => index >= recentStart &&
    message.direction === "inbound" &&
    /\b(?:reserv|hosped|estadia|quarto|luxo|casal)|\b\d{1,2}\s*[/.]\s*\d{1,2}\b/i.test(message.text ?? ""));
  if (anchor === -1) return selectAiConversationMessages(newestFirst);
  const start = Math.max(recentStart, anchor - 6);
  const window = newestFirst.slice(start, anchor + 7).map((message, index) => {
    const text = redactPaymentIdentifiers(message.text ?? "");
    const limit = start + index === anchor ? 1_000 : 200;
    return { ...message, text: text.length > limit ? `${text.slice(0, limit - 1)}…` : text };
  });
  const historical = selectAiConversationMessages(window, 3_700);
  if (!historical.length) return selectAiConversationMessages(newestFirst);
  const gap = "[Contexto selecionado do histórico: há mensagens omitidas entre os trechos. Não associe confirmações entre trechos separados nem suponha continuidade.]\n";
  return [...historical, ...recent.map((message, index) => index === 0
    ? { ...message, text: `${gap}${message.text ?? ""}`.slice(0, MAX_MESSAGE_CHARACTERS) }
    : message)];
}

export async function loadAiConversationMessages(conversationId: string, options: { includeHistoricalBookings?: boolean } = {}): Promise<TriageAgentMessage[]> {
  const rows = await query<TriageAgentMessage>(
    `SELECT direction,
            CASE WHEN automatic THEN '[Mensagem automática do WhatsApp] ' || body ELSE body END AS text,
            to_char(sent_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sentAt",
            CASE WHEN media_type = 'text' THEN NULL ELSE media_type END AS media
     FROM whatsapp_messages WHERE conversation_id = $1
     ORDER BY sent_at DESC, id DESC LIMIT $2`,
    [conversationId, options.includeHistoricalBookings ? 1_000 : MAX_MESSAGES]
  );
  return options.includeHistoricalBookings ? selectAiReadingMessages(rows) : selectAiConversationMessages(rows);
}
