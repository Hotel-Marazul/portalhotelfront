import { randomUUID } from "node:crypto";
import { HttpError } from "../../utils/http-error.js";

export interface AssistantSession {
  id: string; owner: string; role: string; expires: number; busy: boolean; contextKey: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
}

export class AssistantSessions {
  private sessions = new Map<string, AssistantSession>();
  private usage = new Map<string, { day: string; daily: number; minute: number; count: number }>();
  constructor(private readonly now = () => Date.now(), private readonly dailyLimit = 100) {}

  acquire(owner: string, role: string, id: string | undefined, contextKey: string, today: string): AssistantSession {
    const now = this.now();
    for (const [key, session] of this.sessions) if (session.expires < now && !session.busy) this.sessions.delete(key);
    for (const [key, usage] of this.usage) if (usage.day !== today) this.usage.delete(key);
    let session = id ? this.sessions.get(id) : undefined;
    if (id && (!session || session.owner !== owner)) throw new HttpError(404, "Esta conversa expirou ou não está disponível. Inicie uma nova conversa.");
    if (session?.busy) throw new HttpError(409, "Aguarde a resposta atual ou cancele a pergunta.");
    if (!session) {
      if (this.sessions.size >= 200 || [...this.sessions.values()].filter(s => s.owner === owner).length >= 10) {
        throw new HttpError(429, "Há muitas conversas abertas. Aguarde alguns minutos.");
      }
      session = { id: randomUUID(), owner, role, expires: now + 1_800_000, busy: false, contextKey, history: [] };
    }
    const usage = this.usage.get(owner) ?? { day: today, daily: 0, minute: now, count: 0 };
    if (this.usage.size >= 200 && !this.usage.has(owner)) throw new HttpError(429, "O assistente atingiu seu limite de sessões.");
    if (now - usage.minute >= 60_000) { usage.minute = now; usage.count = 0; }
    if (usage.daily >= this.dailyLimit || usage.count >= 6) throw new HttpError(429, "Limite de consultas atingido. Tente novamente mais tarde.");
    usage.daily += 1; usage.count += 1;
    this.usage.set(owner, usage);
    if (session.contextKey !== contextKey || session.role !== role) session.history = [];
    session.contextKey = contextKey; session.role = role; session.busy = true; session.expires = now + 1_800_000;
    this.sessions.set(session.id, session);
    return session;
  }
}
