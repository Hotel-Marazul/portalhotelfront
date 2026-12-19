"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useParams } from "next/navigation";
import { Check } from "lucide-react";
import { getApiBaseUrl } from "../../../services/api";
import SignaturePad, { type SignaturePadHandle } from "../../../components/assinatura/SignaturePad";
import { brl, dayAndTime, firstName, fullDate, isInvalidLinkStatus, shortDate } from "../../../components/assinatura/assinatura-data";
import {
  companionLine, holderAddressLine, type CheckInFormSignResult, type PublicCheckInForm
} from "../../../components/ficha/ficha-data";

type PageState =
  | { kind: "loading" }
  | { kind: "ready"; form: PublicCheckInForm; expiresAt: string | null }
  | { kind: "signed"; result: CheckInFormSignResult }
  | { kind: "invalid" }
  | { kind: "error" };

async function post(path: string, body: unknown) {
  return fetch(`${getApiBaseUrl()}/api/public/check-in-form/${path}`, {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

function Logo() {
  return (
    <Image src="/logo-marazul-recorte.png" alt="Hotel Marazul" width={130} height={44} priority className="mx-auto mb-4 h-auto w-[130px]" />
  );
}

const card = "mb-3 rounded-[14px] border border-[#e3e7e9] p-3.5";
const label = "mb-2 text-[10.5px] font-semibold tracking-[0.08em] text-[#1f5fa8] uppercase";

function Row({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex gap-3 border-t border-[#e3e7e9] py-[6px] first:border-t-0">
      <dt className="w-[84px] shrink-0 text-[#5f6b70]">{name}</dt>
      <dd className="m-0 min-w-0 break-words">{value || "—"}</dd>
    </div>
  );
}

// Página que o titular abre pelo link do WhatsApp ou pelo QR code no balcão: confere a ficha e assina.
export default function FichaPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [hasInk, setHasInk] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const pad = useRef<SignaturePadHandle>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const response = await post("view", { token });
      if (isInvalidLinkStatus(response.status)) return setState({ kind: "invalid" });
      if (!response.ok) return setState({ kind: "error" });
      const body = await response.json() as { form: PublicCheckInForm; expiresAt: string | null };
      setState({ kind: "ready", form: body.form, expiresAt: body.expiresAt });
    } catch {
      setState({ kind: "error" });
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  async function confirm() {
    const signature = pad.current?.toPng();
    if (!signature) return;
    setSending(true);
    setSendError(null);
    try {
      const response = await post("sign", { token, signature });
      if (isInvalidLinkStatus(response.status) && response.status !== 400) return setState({ kind: "invalid" });
      if (!response.ok) {
        setSendError("Não foi possível registrar a assinatura. Tente de novo.");
        return;
      }
      setState({ kind: "signed", result: await response.json() as CheckInFormSignResult });
    } catch {
      setSendError("Sem conexão. Confira a internet e tente de novo.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="min-h-dvh bg-white font-sans text-[14px] leading-[1.45] text-[#1d2327]">
      <div className="mx-auto w-full max-w-[460px] px-[18px] pt-5 pb-8">
        {state.kind === "loading" && (
          <div className="pt-16 text-center text-[#5f6b70]" role="status">
            <Logo />
            Carregando a ficha…
          </div>
        )}

        {state.kind === "error" && (
          <div className="pt-12 text-center">
            <Logo />
            <h1 className="m-0 mb-2 text-xl font-bold">Não foi possível abrir</h1>
            <p className="m-0 mb-4 text-[#5f6b70]">Confira a conexão e tente de novo.</p>
            <button type="button" onClick={() => void load()} className="rounded-xl bg-[#1f5fa8] px-5 py-3 font-semibold text-white">Tentar de novo</button>
          </div>
        )}

        {state.kind === "invalid" && (
          <div className="pt-12 text-center">
            <Logo />
            <h1 className="m-0 mb-2 text-xl font-bold">Este link não vale mais</h1>
            <p className="m-0 text-[#5f6b70]">Ele já foi usado, venceu ou um dado da ficha mudou depois do envio. Peça um novo link na recepção.</p>
          </div>
        )}

        {state.kind === "signed" && (
          <div className="pt-8 text-center">
            <Logo />
            <div className="mx-auto mt-2 mb-4 grid size-16 place-items-center rounded-full bg-[#e6f3ec] text-[#1f7a4d]">
              <Check aria-hidden="true" className="size-8" strokeWidth={2.4} />
            </div>
            <h1 className="m-0 mb-2.5 text-xl font-bold">Ficha assinada</h1>
            <p className="m-0 mb-3 text-[#5f6b70]">
              Obrigado, {firstName(state.result.holderName)}. Você recebe a ficha assinada no seu WhatsApp. Boa estadia!
            </p>
            <p className="mx-auto mt-6 w-[240px] border-t border-[#e3e7e9] pt-1.5 text-xs text-[#5f6b70]">
              {state.result.holderName}
              <br />Assinado em {fullDate(state.result.signedAt)} às {dayAndTime(state.result.signedAt).split(" às ")[1]}
            </p>
          </div>
        )}

        {state.kind === "ready" && (
          <>
            <Logo />
            <h1 className="m-0 mb-1 text-xl font-bold">Olá, {firstName(state.form.holder.name)}</h1>
            <p className="m-0 mb-3.5 text-[#5f6b70]">
              Confira os dados da sua ficha de entrada. Se algo estiver errado, avise a recepção antes de assinar.
            </p>

            <section className={card} aria-label="Titular">
              <div className={label}>Titular</div>
              <dl className="m-0 text-[13.5px]">
                <Row name="Nome" value={state.form.holder.name} />
                <Row name="CPF" value={state.form.holder.cpf} />
                <Row name="Telefone" value={state.form.holder.phone} />
                <Row name="E-mail" value={state.form.holder.email} />
                <Row name="Endereço" value={holderAddressLine(state.form.holder)} />
                <Row name="Profissão" value={state.form.holder.profession} />
                <Row name="Veículo" value={[state.form.holder.vehicle, state.form.holder.plate && `placa ${state.form.holder.plate}`].filter(Boolean).join(" · ")} />
              </dl>
            </section>

            <section className={card} aria-label="Estadia">
              <div className={label}>Estadia</div>
              <div className="flex items-baseline justify-between gap-2">
                <b className="text-[15px]">Quarto {state.form.room.label}{state.form.room.category && ` · ${state.form.room.category}`}</b>
                <span className="text-[13px] text-[#5f6b70]">{state.form.nights} {state.form.nights === 1 ? "noite" : "noites"}</span>
              </div>
              <div className="mb-2 text-[13px] text-[#5f6b70]">{shortDate(state.form.checkInDate)} → {fullDate(state.form.checkOutDate)}</div>
              <dl className="m-0 text-[#5f6b70]">
                <div className="flex justify-between py-[3px]"><dt>Diárias</dt><dd className="m-0 font-medium tabular-nums">{brl(state.form.dailyTotal)}</dd></div>
                <div className="flex justify-between py-[3px]"><dt>Pago</dt><dd className="m-0 font-medium tabular-nums">{brl(state.form.paidTotal)}</dd></div>
              </dl>
              <div className="mt-2 border-t border-[#e3e7e9] pt-2 text-[13px]">
                <span className="text-[#5f6b70]">Acompanhantes: </span>
                {state.form.companions.length ? state.form.companions.map(companionLine).join("; ") : "nenhum"}
              </div>
            </section>

            <section className={card} aria-label="Regras do hotel">
              <div className={label}>Regras do hotel</div>
              <ul lang="pt-BR" className="m-0 list-disc pl-5 text-justify text-[13px] hyphens-auto">
                {state.form.rules.map((rule) => <li key={rule} className="py-[2px]">{rule}</li>)}
              </ul>
            </section>

            <section className={card} aria-label="Uso dos dados e assinatura">
              <div className={label}>Uso dos dados</div>
              <p lang="pt-BR" className="m-0 mb-3 text-justify text-[13px] hyphens-auto">{state.form.consent}</p>
              <div className={label}>Declaração</div>
              <p lang="pt-BR" className="m-0 mb-2.5 text-justify text-[13px] hyphens-auto">{state.form.declaration}</p>
              <SignaturePad ref={pad} onInkChange={setHasInk} disabled={sending} />
              <div className="mt-1.5 flex items-center justify-between text-xs text-[#5f6b70]">
                <span>{state.form.holder.name}{state.form.holder.cpf && <><br />CPF {state.form.holder.cpf}</>}</span>
                <button type="button" className="py-1 text-[13px] font-semibold text-[#1f5fa8]" onClick={() => pad.current?.clear()} disabled={sending}>
                  Limpar
                </button>
              </div>
            </section>

            {sendError && <p role="alert" className="m-0 mb-2 text-[13px] text-[#b42318]">{sendError}</p>}
            <button
              type="button"
              disabled={!hasInk || sending}
              onClick={() => void confirm()}
              className="mt-2 w-full rounded-xl bg-[#1f5fa8] p-3.5 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:bg-[#c5ced3]"
            >
              {sending ? "Registrando…" : "Confirmar assinatura"}
            </button>
            {state.expiresAt && (
              <p className="mt-2.5 mb-0 text-center text-[11.5px] text-[#5f6b70]">
                Link de uso único, válido até {dayAndTime(state.expiresAt)}.<br />Dúvidas? Fale com a recepção.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
