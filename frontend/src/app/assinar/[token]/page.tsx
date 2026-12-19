"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useParams } from "next/navigation";
import { Check } from "lucide-react";
import { getApiBaseUrl } from "../../../services/api";
import SignaturePad, { type SignaturePadHandle } from "../../../components/assinatura/SignaturePad";
import {
  brl, dayAndTime, firstName, fullDate, isInvalidLinkStatus, shortDate, type PublicStatement, type SignResult
} from "../../../components/assinatura/assinatura-data";

type PageState =
  | { kind: "loading" }
  | { kind: "ready"; data: PublicStatement }
  | { kind: "signed"; result: SignResult }
  | { kind: "invalid" }
  | { kind: "error" };

async function post(path: string, body: unknown) {
  return fetch(`${getApiBaseUrl()}/api/public/statement-signature/${path}`, {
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

// Página que o hóspede abre pelo link do WhatsApp ou pelo QR code: confere e assina o termo de consumos.
export default function AssinarPage() {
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
      setState({ kind: "ready", data: await response.json() as PublicStatement });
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
      setState({ kind: "signed", result: await response.json() as SignResult });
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
            Carregando o extrato…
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
            <p className="m-0 text-[#5f6b70]">Ele já foi usado, venceu ou a conta mudou depois do envio. Peça um novo link na recepção.</p>
          </div>
        )}

        {state.kind === "signed" && (
          <div className="pt-8 text-center">
            <Logo />
            <div className="mx-auto mt-2 mb-4 grid size-16 place-items-center rounded-full bg-[#e6f3ec] text-[#1f7a4d]">
              <Check aria-hidden="true" className="size-8" strokeWidth={2.4} />
            </div>
            <h1 className="m-0 mb-2.5 text-xl font-bold">Assinatura registrada</h1>
            <p className="m-0 mb-3 text-[#5f6b70]">
              Obrigado, {firstName(state.result.holderName)}. Você recebe agora o extrato assinado no seu WhatsApp, e o extrato final quando a recepção concluir o check-out.
            </p>
            {state.result.balanceDue > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#f3f6f8] px-3 py-2 text-[13px]">
                Saldo a pagar <b className="tabular-nums">{brl(state.result.balanceDue)}</b>
              </div>
            )}
            <p className="mx-auto mt-6 w-[240px] border-t border-[#e3e7e9] pt-1.5 text-xs text-[#5f6b70]">
              {state.result.holderName}
              {state.result.holderCpf && <><br />CPF {state.result.holderCpf}</>}
              <br />Assinado em {fullDate(state.result.signedAt)} às {dayAndTime(state.result.signedAt).split(" às ")[1]}
            </p>
          </div>
        )}

        {state.kind === "ready" && (
          <>
            <Logo />
            <h1 className="m-0 mb-1 text-xl font-bold">Olá, {firstName(state.data.holder.name)}</h1>
            <p className="m-0 mb-1 text-[13px] text-[#5f6b70]">
              {state.data.holder.name}{state.data.holder.cpf && ` · CPF ${state.data.holder.cpf}`}
            </p>
            <p className="m-0 mb-3.5 text-[#5f6b70]">Confira os consumos da sua estadia. Se estiver tudo certo, assine no quadro abaixo para confirmar.</p>

            <section className={card} aria-label="Estadia">
              <div className={label}>Estadia</div>
              <div className="flex items-baseline justify-between gap-2">
                <b className="text-[15px]">Quarto {state.data.room.label}{state.data.room.category && ` · ${state.data.room.category}`}</b>
                <span className="text-[13px] text-[#5f6b70]">{state.data.nights} {state.data.nights === 1 ? "noite" : "noites"}</span>
              </div>
              <div className="text-[13px] text-[#5f6b70]">{shortDate(state.data.checkInDate)} → {fullDate(state.data.checkOutDate)}</div>
            </section>

            <section className={card} aria-label="Consumos">
              <div className={label}>Consumos</div>
              <ul className="m-0 list-none p-0">
                {state.data.consumptions.map((item, index) => (
                  <li key={`${item.createdAt}-${index}`} className="flex justify-between gap-2.5 border-t border-[#e3e7e9] py-[7px] first:border-t-0">
                    <div>
                      {item.quantity} × {item.itemName}
                      <small className="block text-[11.5px] text-[#5f6b70]">{dayAndTime(item.createdAt)}</small>
                    </div>
                    <span className="font-medium whitespace-nowrap tabular-nums">{brl(item.amount)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-[#e3e7e9] pt-2 font-semibold">
                <span>Total de consumos</span><span className="tabular-nums">{brl(state.data.consumptionsTotal)}</span>
              </div>
            </section>

            <section className={card} aria-label="Sua conta">
              <div className={label}>Sua conta</div>
              <dl className="m-0 text-[#5f6b70]">
                <div className="flex justify-between py-[3px]"><dt>Diárias</dt><dd className="m-0 font-medium tabular-nums">{brl(state.data.dailyTotal)}</dd></div>
                <div className="flex justify-between py-[3px]"><dt>Consumos</dt><dd className="m-0 font-medium tabular-nums">{brl(state.data.consumptionsTotal)}</dd></div>
                <div className="flex justify-between py-[3px]"><dt>Pago</dt><dd className="m-0 font-medium tabular-nums">- {brl(state.data.paidTotal)}</dd></div>
              </dl>
              <div className="mt-1.5 flex justify-between border-t border-[#e3e7e9] pt-2 text-base font-bold text-[#1f5fa8]">
                <span>Saldo a pagar</span><span className="tabular-nums">{brl(state.data.balanceDue)}</span>
              </div>
            </section>

            <section className={card} aria-label="Termo de reconhecimento">
              <div className={label}>Termo de reconhecimento</div>
              <p lang="pt-BR" className="m-0 mb-2.5 text-justify text-[13px] hyphens-auto">{state.data.termText}</p>
              <SignaturePad ref={pad} onInkChange={setHasInk} disabled={sending} />
              <div className="mt-1.5 flex items-center justify-between text-xs text-[#5f6b70]">
                <span>{state.data.holder.name}{state.data.holder.cpf && <><br />CPF {state.data.holder.cpf}</>}</span>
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
            {state.data.expiresAt && (
              <p className="mt-2.5 mb-0 text-center text-[11.5px] text-[#5f6b70]">
                Link de uso único, válido até {dayAndTime(state.data.expiresAt)}.<br />Dúvidas? Fale com a recepção.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
