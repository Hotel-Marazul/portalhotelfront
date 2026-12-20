"use client";

import { Check, ChevronRight, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import apiClient from "../../services/api";
import type { GuestForm, PricingRule } from "../../types/reservations";
import { apiErrorMessage } from "../../utils/api-error";
import { formatCPF } from "../../utils/cpf.ts";
import { formatPhone } from "../../utils/format";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Select from "../ui/Select";
import Switch from "../ui/Switch";
import { cx } from "../ui/cx";
import { cepFields, clientPayload, emptyClientForm, formatCep, type CepAddress, type ClientFormData } from "../nova-reserva/nova-reserva-data";
import { INCLUDED_ADDITIONAL_GUESTS } from "./reserva-data";
import {
  ADULT_AGE, GUARDIAN_OPTIONS, ageAtCheckIn, ageOnDate, companionMissing, firstPendingPerson, holderMissing, type PersonKey,
} from "./acompanhantes-data";

/* ---------- Cadastro do titular ---------- */

export type HolderState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; form: ClientFormData };

/** Lê o cadastro do titular (CEP ou país ficam lá, não na reserva). */
export function useHolderClient(clientId: string | null, active: boolean) {
  const [state, setState] = useState<HolderState>({ status: "loading" });
  const requestId = useRef(0);

  const load = useCallback(() => {
    if (!clientId) return;
    const id = ++requestId.current;
    setState({ status: "loading" });
    apiClient.get(`/api/client/${clientId}`)
      .then(({ data }) => {
        if (id !== requestId.current) return;
        setState({
          status: "ready",
          form: {
            ...emptyClientForm,
            fullName: data.fullName || "",
            cpf: data.cpf || "",
            email: data.email || "",
            fone: formatPhone(data.fone),
            automovel: data.automovel || "",
            placa: data.placa || "",
            address: data.address || "",
            city: data.city || "",
            state: data.state || "",
            profession: data.profession || "",
            cep: data.cep || "",
            neighborhood: data.neighborhood || "",
            livesAbroad: Boolean(data.livesAbroad),
            country: data.country || "",
          },
        });
      })
      .catch((error) => {
        if (id !== requestId.current) return;
        setState({ status: "error", message: apiErrorMessage(error, "Não foi possível ler o cadastro do titular.") });
      });
  }, [clientId]);

  useEffect(() => {
    if (active) load();
  }, [active, load]);

  // Grava o endereço no cadastro mantendo o resto como está.
  const save = useCallback(async (form: ClientFormData) => {
    if (!clientId) return;
    // CPF vazio na edição mantém o gravado: salvar o CEP não revalida um CPF antigo.
    await apiClient.put(`/api/client/${clientId}`, clientPayload({ ...form, cpf: "" }, "editar"));
    setState({ status: "ready", form });
  }, [clientId]);

  return { state, reload: load, save };
}

/* ---------- Lista ---------- */

interface Props {
  holderName: string;
  holder: HolderState;
  onSaveHolder: (form: ClientFormData) => Promise<void>;
  guests: GuestForm[];
  /** `false`: não salvou (a recepção desistiu do motivo de alterar uma concluída); o painel continua aberto. */
  onSaveGuest: (index: number, guest: GuestForm) => Promise<void | false>;
  /** AAAA-MM-DD: a idade dos acompanhantes conta nessa data. */
  checkInDate: string;
  pricingRules: PricingRule[];
  /** Antes do check-in: mostra o que falta de cada pessoa. */
  showPending: boolean;
  editable: boolean;
  openKey: PersonKey | null;
  onOpenChange: (key: PersonKey | null) => void;
  /** Recém-barrado no "Fazer check-in": o resumo chama atenção. */
  highlight?: boolean;
  /** Preço, alimentação e ocupação em aberto: só "Editar" resolve. */
  detailsPending?: boolean;
  onEdit?: () => void;
  onOpenFullProfile?: () => void;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const ruleLabel = (rule: PricingRule) => rule.description || rule.name;

function MissingTag({ missing, pending }: { missing: string[] | null; pending: boolean }) {
  if (!pending) return null;
  if (missing === null) return <span className="text-xs text-fg-3">conferindo…</span>;
  if (missing.length === 0) {
    return <span className="inline-flex items-center gap-1 text-xs text-accent"><Check aria-hidden="true" className="size-3.5" />completo</span>;
  }
  return <span className="text-right text-xs text-warn">falta: {missing.join(", ")}</span>;
}

export default function CheckInPessoas({
  holderName,
  holder,
  onSaveHolder,
  guests,
  onSaveGuest,
  checkInDate,
  pricingRules,
  showPending,
  editable,
  openKey,
  onOpenChange,
  highlight = false,
  detailsPending = false,
  onEdit,
  onOpenFullProfile,
}: Props) {
  const holderMiss = holder.status === "ready" ? holderMissing(holder.form) : null;
  const companionsMiss = guests.map((guest) => companionMissing(guest, checkInDate));
  const missingCount = (holderMiss?.length ?? 0) + companionsMiss.reduce((sum, item) => sum + item.length, 0);
  const people = 1 + guests.length;
  const complete = (holderMiss && holderMiss.length === 0 ? 1 : 0) + companionsMiss.filter((item) => item.length === 0).length;
  const firstPending = firstPendingPerson(holderMiss, companionsMiss);

  const toggle = (key: PersonKey) => onOpenChange(openKey === key ? null : key);

  return (
    <div className="flex flex-col gap-3">
      {showPending && (
        <div
          role="status"
          className={cx(
            "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px]",
            highlight && missingCount > 0 && "rounded-block border border-warn-border bg-warn-bg px-3 py-2 text-warn-fg",
          )}
        >
          <span>
            {holder.status === "loading" && missingCount === 0 ? (
              "Conferindo o cadastro do titular…"
            ) : missingCount > 0 ? (
              <>
                <strong className="font-semibold">Faltam {missingCount} {missingCount === 1 ? "dado" : "dados"}</strong> para o check-in
                {firstPending !== null && openKey !== firstPending && (
                  <> · <button type="button" className="cursor-pointer text-warn underline underline-offset-2" onClick={() => onOpenChange(firstPending)}>ir para o primeiro</button></>
                )}
              </>
            ) : (
              <span className="text-accent">Tudo pronto para o check-in.</span>
            )}
          </span>
          <span className="flex items-center gap-2 text-xs text-fg-3">
            {complete} de {people} {people === 1 ? "completo" : "completos"}
            <span aria-hidden="true" className="h-1.5 w-24 overflow-hidden rounded-sm bg-border-soft">
              <span className="block h-full bg-accent" style={{ width: `${Math.round((complete / people) * 100)}%` }} />
            </span>
          </span>
        </div>
      )}

      {showPending && detailsPending && (
        <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] text-warn">
          Preço, alimentação e ocupação ainda em aberto.
          {onEdit && <Button size="sm" onClick={onEdit}>Completar em Editar</Button>}
        </p>
      )}

      <ul className="m-0 flex list-none flex-col overflow-hidden rounded-block border border-border-soft p-0">
        <li className="border-b border-rule last:border-b-0">
          <PersonRow
            open={openKey === "holder"}
            onToggle={() => toggle("holder")}
            name={holderName}
            subtitle={["Titular", holder.status === "ready" && holder.form.fone ? holder.form.fone : null].filter(Boolean).join(" · ")}
            right={<MissingTag missing={holderMiss} pending={showPending} />}
          />
          {openKey === "holder" && (
            <HolderPanel holder={holder} editable={editable} onSave={onSaveHolder} onOpenFullProfile={onOpenFullProfile} />
          )}
        </li>
        {guests.map((guest, index) => {
          const included = index < INCLUDED_ADDITIONAL_GUESTS;
          const rule = pricingRules.find((item) => item.id === guest.pricingRuleId);
          const age = ageAtCheckIn(guest, checkInDate);
          const subtitle = [
            age === null ? "idade a confirmar" : `${age} ${age === 1 ? "ano" : "anos"}${age < ADULT_AGE ? " · menor" : ""}`,
            included ? "completa a tarifa de casal" : rule ? ruleLabel(rule) : "adicional",
          ].join(" · ");
          return (
            <li key={guest.id ?? index} className="border-b border-rule last:border-b-0">
              <PersonRow
                open={openKey === index}
                onToggle={() => toggle(index)}
                name={guest.name.trim() || `Acompanhante ${index + 1}`}
                muted={!guest.name.trim()}
                subtitle={subtitle}
                right={<MissingTag missing={companionsMiss[index]} pending={showPending} />}
              />
              {openKey === index && (
                <CompanionPanel
                  guest={guest}
                  checkInDate={checkInDate}
                  editable={editable}
                  onCancel={() => onOpenChange(null)}
                  onSave={async (next) => {
                    if (await onSaveGuest(index, next) === false) return;
                    // Salvo: segue para a próxima pessoa que ainda tem pendência.
                    const after = guests.map((item, i) => (i === index ? next : item));
                    const nextIndex = after.findIndex((item, i) => i !== index && companionMissing(item, checkInDate).length > 0);
                    onOpenChange(showPending && nextIndex >= 0 ? nextIndex : null);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>

      {editable && (
        <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-fg-3">
          Para incluir ou tirar alguém, ou mudar a regra de preço, use Editar.
          {onEdit && <Button size="sm" variant="ghost" onClick={onEdit}>Editar hóspedes</Button>}
        </p>
      )}
    </div>
  );
}

function PersonRow({ open, onToggle, name, subtitle, right, muted = false }: {
  open: boolean;
  onToggle: () => void;
  name: string;
  subtitle: string;
  right: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cx(
        "grid w-full cursor-pointer grid-cols-[28px_minmax(0,1fr)_auto_16px] items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-accent-50",
        open && "bg-accent-50",
      )}
    >
      <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-muted text-[11px] font-semibold text-fg-2">
        {initials(name)}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={cx("truncate font-medium", muted && "text-fg-3")}>{name}</span>
        <span className="truncate text-xs text-fg-3">{subtitle}</span>
      </span>
      {right}
      <ChevronRight aria-hidden="true" className={cx("size-4 text-fg-3 transition-transform", open && "rotate-90")} />
    </button>
  );
}

function PanelActions({ saving, disabled, onCancel, onSave }: { saving: boolean; disabled?: boolean; onCancel: () => void; onSave: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      <Button size="sm" variant="ghost" disabled={saving} onClick={onCancel}>Cancelar</Button>
      <Button size="sm" variant="primary" disabled={saving || disabled} onClick={onSave}>{saving ? "Salvando…" : "Salvar"}</Button>
    </div>
  );
}

function HolderPanel({ holder, editable, onSave, onOpenFullProfile }: {
  holder: HolderState;
  editable: boolean;
  onSave: (form: ClientFormData) => Promise<void>;
  onOpenFullProfile?: () => void;
}) {
  const [draft, setDraft] = useState<ClientFormData | null>(holder.status === "ready" ? holder.form : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cepState, setCepState] = useState<{ loading: boolean; message: string | null }>({ loading: false, message: null });
  const lastCep = useRef("");

  useEffect(() => {
    if (holder.status === "ready") setDraft(holder.form);
  }, [holder]);

  if (holder.status === "loading") {
    return <p className="m-0 bg-accent-50 px-3.5 pb-3.5 pl-[54px] text-[13px] text-fg-3">Carregando o cadastro…</p>;
  }
  if (holder.status === "error" || !draft) {
    return <p className="m-0 bg-accent-50 px-3.5 pb-3.5 pl-[54px] text-[13px] text-danger">{holder.status === "error" ? holder.message : ""}</p>;
  }

  const set = (field: keyof ClientFormData, value: string | boolean) => setDraft((prev) => (prev ? { ...prev, [field]: value } : prev));

  async function handleCep(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, 8);
    set("cep", digits);
    if (digits.length !== 8 || digits === lastCep.current) {
      if (digits.length !== 8) setCepState({ loading: false, message: null });
      return;
    }
    lastCep.current = digits;
    setCepState({ loading: true, message: null });
    try {
      const { data } = await apiClient.get<CepAddress>(`/api/cep/${digits}`);
      if (lastCep.current !== digits) return;
      setDraft((prev) => (prev ? { ...prev, ...cepFields(data) } : prev));
      setCepState({ loading: false, message: null });
    } catch (err) {
      if (lastCep.current !== digits) return;
      setCepState({ loading: false, message: apiErrorMessage(err, "Não foi possível buscar o CEP.") });
    }
  }

  const missing = holderMissing(draft);
  const place = [draft.address, draft.neighborhood, [draft.city, draft.state].filter(Boolean).join("/")].filter(Boolean).join(", ");

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível salvar o cadastro."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 bg-accent-50 px-3.5 pb-3.5 pl-[54px] max-[480px]:pl-3.5">
      <div className="grid grid-cols-2 gap-2 max-[480px]:grid-cols-1">
        {draft.livesAbroad ? (
          <Field label="País">
            <Input value={draft.country} maxLength={60} disabled={!editable} onChange={(event) => set("country", event.target.value)} />
          </Field>
        ) : (
          <Field label="CEP" hint={cepState.message ?? (place || undefined)}>
            <Input
              inputMode="numeric"
              placeholder="00000-000"
              className="[&_input]:font-mono"
              value={formatCep(draft.cep)}
              disabled={!editable}
              icon={cepState.loading ? <Loader2 className="animate-spin" /> : undefined}
              onChange={(event) => void handleCep(event.target.value)}
            />
          </Field>
        )}
        <Field label="CPF">
          <Input className="[&_input]:font-mono" value={draft.cpf ? formatCPF(draft.cpf) : ""} placeholder="Não informado" readOnly disabled />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Switch
          checked={draft.livesAbroad}
          disabled={!editable}
          onCheckedChange={(checked) => { set("livesAbroad", checked); setCepState({ loading: false, message: null }); }}
          label="Mora fora do Brasil"
        />
        {onOpenFullProfile && (
          <button type="button" className="cursor-pointer text-xs text-fg-2 underline underline-offset-2" onClick={onOpenFullProfile}>
            Abrir cadastro completo
          </button>
        )}
      </div>
      {error && <p role="alert" className="m-0 text-[13px] text-danger">{error}</p>}
      {editable && (
        <PanelActions
          saving={saving}
          disabled={missing.length > 0}
          onCancel={() => { setDraft(holder.form); setError(null); }}
          onSave={() => void save()}
        />
      )}
    </div>
  );
}

function CompanionPanel({ guest, checkInDate, editable, onCancel, onSave }: {
  guest: GuestForm;
  checkInDate: string;
  editable: boolean;
  onCancel: () => void;
  onSave: (guest: GuestForm) => Promise<void>;
}) {
  const [draft, setDraft] = useState<GuestForm>(guest);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Com nascimento, a idade acompanha a data de entrada (como o backend grava).
  const set = (field: keyof GuestForm, value: string | boolean | null) => setDraft((prev) => {
    const next = { ...prev, [field]: value };
    if (field === "birthDate" && typeof value === "string") {
      const age = ageOnDate(value, checkInDate);
      if (age !== null) next.age = age;
    }
    return next;
  });

  const age = ageAtCheckIn(draft, checkInDate);
  const minor = age !== null && age < ADULT_AGE;
  const ageChanged = draft.age !== guest.age;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível salvar o acompanhante."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 bg-accent-50 px-3.5 pb-3.5 pl-[54px] max-[480px]:pl-3.5">
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2 max-[480px]:grid-cols-1">
        <Field label="Nome">
          <Input value={draft.name} disabled={!editable} onChange={(event) => set("name", event.target.value)} />
        </Field>
        <Field label="Nascimento" hint={age !== null ? `${age} ${age === 1 ? "ano" : "anos"} na entrada` : undefined}>
          <Input type="date" className="[&_input]:font-mono" value={draft.birthDate ?? ""} disabled={!editable}
            onChange={(event) => set("birthDate", event.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2 max-[480px]:grid-cols-1">
        <Field label="CPF">
          <Input inputMode="numeric" className="[&_input]:font-mono" value={draft.cpf ?? ""} placeholder="Se tiver" disabled={!editable}
            onChange={(event) => set("cpf", event.target.value)} />
        </Field>
        <Field label="Outro documento">
          <Input value={draft.document ?? ""} placeholder="RG, certidão, passaporte" disabled={!editable}
            onChange={(event) => set("document", event.target.value)} />
        </Field>
      </div>
      {minor && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 max-[480px]:grid-cols-1">
          <Field label="Menor de 18 · vínculo com o titular">
            <Select value={draft.guardian ?? ""} disabled={!editable} onChange={(event) => set("guardian", event.target.value || null)}>
              <option value="">Escolher</option>
              {GUARDIAN_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
          </Field>
          {draft.guardian === "authorized" && (
            <Switch
              checked={Boolean(draft.authorizationChecked)}
              disabled={!editable}
              onCheckedChange={(checked) => set("authorizationChecked", checked)}
              label="Autorização conferida"
            />
          )}
        </div>
      )}
      {ageChanged && <p className="m-0 text-xs text-warn">A idade mudou pelo nascimento: o total da reserva pode ser recalculado.</p>}
      {error && <p role="alert" className="m-0 text-[13px] text-danger">{error}</p>}
      {editable && <PanelActions saving={saving} onCancel={onCancel} onSave={() => void save()} />}
    </div>
  );
}
