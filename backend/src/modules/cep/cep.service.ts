/**
 * Endereço pelo CEP em serviços públicos (ViaCEP e, se falhar, BrasilAPI).
 * Só o CEP sai do sistema; nada do hóspede vai junto.
 */
export interface CepAddress {
  cep: string;
  street: string;
  neighborhood: string;
  city: string;
  state: string;
}

export type CepLookup = { status: "found"; address: CepAddress } | { status: "not_found" } | { status: "unavailable" };

type FetchLike = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const TIMEOUT_MS = 4_000;
const CACHE_LIMIT = 1_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1_000;

export const normalizeCep = (value: string) => value.replace(/\D/g, "");
export const isCep = (value: string) => /^\d{8}$/.test(value);

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const uf = (value: unknown) => {
  const state = text(value, 2).toUpperCase();
  return /^[A-Z]{2}$/.test(state) ? state : "";
};

// Resposta de cada provedor: endereço, "não existe" ou null (falhou, tenta o próximo).
type Provider = { url: (cep: string) => string; parse: (status: number, body: unknown, cep: string) => CepLookup | null };

const providers: Provider[] = [
  {
    url: (cep) => `https://viacep.com.br/ws/${cep}/json/`,
    parse: (status, body, cep) => {
      if (status === 400) return { status: "not_found" };
      if (status !== 200 || !body || typeof body !== "object") return null;
      const data = body as Record<string, unknown>;
      if (data.erro === true || data.erro === "true") return { status: "not_found" };
      const city = text(data.localidade, 100);
      if (!city) return null;
      return { status: "found", address: { cep, street: text(data.logradouro, 200), neighborhood: text(data.bairro, 100), city, state: uf(data.uf) } };
    }
  },
  {
    url: (cep) => `https://brasilapi.com.br/api/cep/v2/${cep}`,
    parse: (status, body, cep) => {
      if (status === 404) return { status: "not_found" };
      if (status !== 200 || !body || typeof body !== "object") return null;
      const data = body as Record<string, unknown>;
      const city = text(data.city, 100);
      if (!city) return null;
      return { status: "found", address: { cep, street: text(data.street, 200), neighborhood: text(data.neighborhood, 100), city, state: uf(data.state) } };
    }
  }
];

// Diz qual provedor falhou e por quê; o CEP fica fora do log.
function logProviderFailure(provider: Provider, reason: string) {
  console.warn(JSON.stringify({ event: "cep_provider_failed", provider: new URL(provider.url("00000000")).hostname, reason }));
}

const cache = new Map<string, { at: number; result: CepLookup }>();

export function clearCepCache() {
  cache.clear();
}

export async function lookupCep(rawCep: string, fetcher: FetchLike = fetch as unknown as FetchLike, now = Date.now()): Promise<CepLookup> {
  const cep = normalizeCep(rawCep);
  if (!isCep(cep)) return { status: "not_found" };
  const cached = cache.get(cep);
  if (cached && now - cached.at < CACHE_TTL_MS) return cached.result;

  let notFound = false;
  for (const provider of providers) {
    try {
      const response = await fetcher(provider.url(cep), { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" } });
      const body = response.status === 200 ? await response.json() : null;
      const result = provider.parse(response.status, body, cep);
      if (result?.status === "found") {
        if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
        cache.set(cep, { at: now, result });
        return result;
      }
      if (result?.status === "not_found") notFound = true;
      else if (!result) logProviderFailure(provider, `http_${response.status}`);
    } catch (error) {
      // Rede, tempo esgotado ou JSON inválido: registra e tenta o próximo provedor.
      logProviderFailure(provider, error instanceof Error ? error.name : "unknown_error");
    }
  }
  // "Não existe" só quando algum provedor respondeu isso; senão, fora do ar.
  return notFound ? { status: "not_found" } : { status: "unavailable" };
}
