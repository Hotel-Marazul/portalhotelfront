"use client";

import { useEffect, useState } from "react";
import { CalendarPlus, Pencil } from "lucide-react";
import apiClient from "../../services/api";
import type { ReservationStatus } from "../../types/reservations";
import { apiErrorMessage } from "../../utils/api-error";
import { formatCPF } from "../../utils/cpf";
import { formatCurrency, formatPhone, formatStayPeriod } from "../../utils/format";
import { formatReservationCalendarDate } from "../../utils/reservation";
import ModalHospede from "../clientes/ModalHospede";
import ModalNovaReserva from "../clientes/ModalNovaReserva";
import Button from "../ui/Button";
import Sheet from "../ui/Sheet";
import { ReservationStatusChip } from "../ui/StatusChip";
import { peopleLabel, StayRow } from "./GuestProfile";
import { asListedGuest, currentStayLabel, roomLabel, splitStays, stayTotals, type GuestClient } from "./hospedes-data";

interface GuestFichaSheetProps {
  /** Hóspede a mostrar; null fecha. */
  clientId: string | null;
  onClose: () => void;
}

const sectionTitle = "m-0 text-[13px] font-semibold text-fg-2";
const fieldGrid = "m-0 grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]";

function value(text: string | undefined | null) {
  return text?.trim() || "—";
}

function cepLabel(cep: string | undefined) {
  const digits = cep?.replace(/\D/g, "") ?? "";
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : "—";
}

// Ficha completa do hóspede no centro da tela, aberta de dentro da reserva ("Ver ficha").
// Cadastro inteiro à esquerda; estadias (atual, próximas e histórico) à direita.
export default function GuestFichaSheet({ clientId, onClose }: GuestFichaSheetProps) {
  const [client, setClient] = useState<GuestClient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [newReservationOpen, setNewReservationOpen] = useState(false);
  const today = formatReservationCalendarDate(new Date());

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    apiClient
      .get<GuestClient>(`/api/client/${clientId}`)
      .then((response) => { if (!cancelled) { setClient(asListedGuest(response.data)); setError(null); } })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, "Não foi possível abrir a ficha do hóspede.")); });
    return () => { cancelled = true; };
  }, [clientId, reloadKey]);

  // Outro hóspede (ou fechar e abrir de novo) não mostra a ficha anterior enquanto carrega.
  const shown = client && client.id === clientId ? client : null;
  const { current, upcoming, history } = splitStays(shown?.reservations, today);
  const totals = stayTotals(shown?.reservations);

  return (
    <>
      <Sheet
        open={!!clientId}
        onOpenChange={(next) => { if (!next) onClose(); }}
        placement="center"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-y-auto min-[1000px]:flex-row min-[1000px]:overflow-hidden"
        title={shown?.fullName ?? "Ficha do hóspede"}
        description={shown ? "Ficha do hóspede" : undefined}
        closeLabel="Fechar ficha"
        headerAside={shown ? (
          <span className="flex shrink-0 items-center gap-2 sm:pt-0.5">
            <Button variant="primary" size="sm" onClick={() => setNewReservationOpen(true)}>
              <CalendarPlus aria-hidden="true" />
              Nova reserva
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil aria-hidden="true" />
              Editar
            </Button>
          </span>
        ) : undefined}
      >
        {!shown ? (
          <p className={error ? "m-0 px-6 py-5 text-sm text-danger" : "m-0 px-6 py-5 text-sm text-fg-3"}>
            {error ?? "Carregando a ficha…"}
          </p>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 flex-col gap-6 px-6 py-5 min-[1000px]:min-h-0 min-[1000px]:overflow-y-auto">
              <section aria-labelledby="ficha-c-contato" className="flex flex-col gap-2.5">
                <h3 id="ficha-c-contato" className={sectionTitle}>Contato</h3>
                <dl className={fieldGrid}>
                  <dt className="text-fg-3">Telefone</dt><dd className="m-0 font-mono">{formatPhone(shown.fone) || "—"}</dd>
                  <dt className="text-fg-3">E-mail</dt><dd className="m-0 break-words">{value(shown.email)}</dd>
                </dl>
              </section>

              <section aria-labelledby="ficha-c-documentos" className="flex flex-col gap-2.5">
                <h3 id="ficha-c-documentos" className={sectionTitle}>Documento</h3>
                <dl className={fieldGrid}>
                  <dt className="text-fg-3">CPF</dt><dd className="m-0 font-mono">{shown.cpf ? formatCPF(shown.cpf) : "—"}</dd>
                  <dt className="text-fg-3">Profissão</dt><dd className="m-0 break-words">{value(shown.profession)}</dd>
                </dl>
              </section>

              <section aria-labelledby="ficha-c-endereco" className="flex flex-col gap-2.5">
                <h3 id="ficha-c-endereco" className={sectionTitle}>Endereço</h3>
                <dl className={fieldGrid}>
                  {shown.livesAbroad ? (
                    <>
                      <dt className="text-fg-3">Endereço</dt><dd className="m-0 break-words">{value(shown.address)}</dd>
                      <dt className="text-fg-3">Cidade</dt><dd className="m-0 break-words">{value(shown.city)}</dd>
                      <dt className="text-fg-3">País</dt><dd className="m-0 break-words">{value(shown.country)}</dd>
                    </>
                  ) : (
                    <>
                      <dt className="text-fg-3">CEP</dt><dd className="m-0 font-mono">{cepLabel(shown.cep)}</dd>
                      <dt className="text-fg-3">Endereço</dt><dd className="m-0 break-words">{value(shown.address)}</dd>
                      <dt className="text-fg-3">Bairro</dt><dd className="m-0 break-words">{value(shown.neighborhood)}</dd>
                      <dt className="text-fg-3">Cidade</dt>
                      <dd className="m-0 break-words">{[shown.city?.trim(), shown.state?.trim()].filter(Boolean).join("/") || "—"}</dd>
                    </>
                  )}
                </dl>
              </section>

              <section aria-labelledby="ficha-c-veiculo" className="flex flex-col gap-2.5">
                <h3 id="ficha-c-veiculo" className={sectionTitle}>Veículo</h3>
                <dl className={fieldGrid}>
                  <dt className="text-fg-3">Modelo</dt><dd className="m-0 break-words">{value(shown.automovel)}</dd>
                  <dt className="text-fg-3">Placa</dt><dd className="m-0 font-mono">{value(shown.placa)}</dd>
                </dl>
              </section>
            </div>

            <aside aria-labelledby="ficha-c-estadias" className="flex shrink-0 flex-col gap-5 border-rule bg-bg/40 px-6 py-5 max-[999px]:border-t min-[1000px]:w-[460px] min-[1000px]:overflow-y-auto min-[1000px]:border-l">
              <h3 id="ficha-c-estadias" className="sr-only">Estadias</h3>
              <dl className="m-0 grid grid-cols-3 gap-2">
                <div className="flex flex-col-reverse gap-0.5"><dt className="text-xs text-fg-3">Estadias</dt><dd className="m-0 font-mono text-lg font-medium">{totals.stays}</dd></div>
                <div className="flex flex-col-reverse gap-0.5"><dt className="text-xs text-fg-3">Noites</dt><dd className="m-0 font-mono text-lg font-medium">{totals.nights}</dd></div>
                <div className="flex min-w-0 flex-col-reverse gap-0.5"><dt className="text-xs text-fg-3">Total</dt><dd className="m-0 truncate font-mono text-lg font-medium" title={formatCurrency(totals.total)}>{formatCurrency(totals.total)}</dd></div>
              </dl>

              {current && (
                <div className="flex flex-col gap-1.5 rounded-block border border-rule bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-accent">{currentStayLabel(current, today)}</span>
                    <ReservationStatusChip status={current.status as ReservationStatus} />
                  </div>
                  <span className="font-medium">
                    <span className="font-mono">{roomLabel(current)}</span> · <span className="font-mono">{formatStayPeriod(current.checkInDate, current.checkOutDate)}</span>
                  </span>
                  <span className="text-[13px] text-fg-2">
                    {[current.room?.categoryName, peopleLabel(current)].filter(Boolean).join(" · ")} · <span className="font-mono">{formatCurrency(current.totalPrice)}</span>
                  </span>
                </div>
              )}

              {upcoming.length > 0 && (
                <section aria-labelledby="ficha-c-proximas" className="flex flex-col">
                  <h3 id="ficha-c-proximas" className={sectionTitle}>Próximas reservas</h3>
                  <ul className="m-0 list-none p-0">{upcoming.map((stay) => <StayRow key={stay.id} stay={stay} />)}</ul>
                </section>
              )}

              <section aria-labelledby="ficha-c-historico" className="flex flex-col">
                <h3 id="ficha-c-historico" className={sectionTitle}>Histórico</h3>
                {history.length === 0
                  ? <p className="m-0 py-2.5 text-[13px] text-fg-3">Nenhuma estadia anterior.</p>
                  : <ul className="m-0 list-none p-0">{history.map((stay) => <StayRow key={stay.id} stay={stay} />)}</ul>}
              </section>
            </aside>
          </>
        )}
      </Sheet>

      {shown && (
        <ModalHospede
          open={editOpen}
          onClose={() => setEditOpen(false)}
          onSuccess={() => setReloadKey((key) => key + 1)}
          mode="editar"
          hospedeId={shown.id}
        />
      )}

      {shown && newReservationOpen && (
        <ModalNovaReserva
          open={newReservationOpen}
          onClose={() => setNewReservationOpen(false)}
          onSuccess={() => setReloadKey((key) => key + 1)}
          initialValues={{ client: { id: shown.id, fullName: shown.fullName, cpf: shown.cpf, email: shown.email } }}
        />
      )}
    </>
  );
}
