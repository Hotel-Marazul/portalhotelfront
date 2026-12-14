"use client";

import { formatPhoneInput } from "../../utils/format";
import { Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Switch from "../ui/Switch";
import { cepFields, formatCep, formatDocument, type CepAddress, type ClientFormData, type ClientFormErrors } from "./nova-reserva-data";

interface ClientFieldsProps {
  value: ClientFormData;
  onChange: (field: keyof ClientFormData, value: string | boolean) => void;
  errors?: ClientFormErrors;
  // Profissão, automóvel e placa ficam para o cadastro completo; na nova reserva, o check-in completa.
  withVehicle?: boolean;
  disabled?: boolean;
}

// Campos do cliente, iguais no cadastro de hóspede e no cadastro dentro da nova reserva.
export default function ClientFields({ value, onChange, errors = {}, withVehicle = false, disabled }: ClientFieldsProps) {
  const [cepState, setCepState] = useState<{ loading: boolean; message: string | null }>({ loading: false, message: null });
  const lastCep = useRef("");

  // Com os 8 dígitos, busca o endereço (pelo backend: ViaCEP, BrasilAPI de reserva).
  async function handleCep(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, 8);
    onChange("cep", digits);
    if (digits.length !== 8 || digits === lastCep.current) {
      if (digits.length !== 8) setCepState({ loading: false, message: null });
      return;
    }
    lastCep.current = digits;
    setCepState({ loading: true, message: null });
    try {
      const { data } = await apiClient.get<CepAddress>(`/api/cep/${digits}`);
      if (lastCep.current !== digits) return;
      for (const [field, fieldValue] of Object.entries(cepFields(data))) {
        onChange(field as keyof ClientFormData, fieldValue as string);
      }
      setCepState({ loading: false, message: data.street ? "Endereço preenchido. Complete o número." : "CEP da cidade: preencha rua e número." });
    } catch (error) {
      if (lastCep.current !== digits) return;
      setCepState({ loading: false, message: apiErrorMessage(error, "Não foi possível buscar o CEP. Preencha o endereço à mão.") });
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="Nome completo" required error={errors.fullName}>
        <Input name="fullName" autoComplete="name" value={value.fullName} disabled={disabled}
          onChange={(event) => onChange("fullName", event.target.value)} />
      </Field>
      <Field label="Telefone" required error={errors.fone}>
        <Input name="fone" type="tel" autoComplete="tel" value={value.fone} disabled={disabled}
          placeholder="51 99856-8783" onChange={(event) => onChange("fone", formatPhoneInput(event.target.value))} />
      </Field>
      <Field label="CPF" hint="Opcional na reserva. Pode ser preenchido no check-in." error={errors.cpf}>
        <Input name="cpf" inputMode="numeric" placeholder="000.000.000-00" className="[&_input]:font-mono"
          value={formatDocument(value.cpf)} disabled={disabled}
          onChange={(event) => onChange("cpf", event.target.value.includes("*") ? event.target.value : event.target.value.replace(/\D/g, ""))} />
      </Field>
      <Field label="E-mail" error={errors.email}>
        <Input name="email" type="email" autoComplete="email" placeholder="opcional" value={value.email} disabled={disabled}
          onChange={(event) => onChange("email", event.target.value)} />
      </Field>
      <Switch
        className="sm:col-span-2"
        checked={value.livesAbroad}
        disabled={disabled}
        onCheckedChange={(checked) => { onChange("livesAbroad", checked); setCepState({ loading: false, message: null }); }}
        label="Mora fora do Brasil"
      />
      {value.livesAbroad ? (
        <Field label="País" hint="Exigido no check-in.">
          <Input name="country" autoComplete="country-name" maxLength={60} value={value.country} disabled={disabled}
            onChange={(event) => onChange("country", event.target.value)} />
        </Field>
      ) : (
        <Field label="CEP" hint={cepState.message ?? "Opcional no cadastro, exigido no check-in."} error={errors.cep}>
          <Input name="cep" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" className="[&_input]:font-mono"
            value={formatCep(value.cep)} disabled={disabled}
            icon={cepState.loading ? <Loader2 className="animate-spin" /> : undefined}
            onChange={(event) => void handleCep(event.target.value)} />
        </Field>
      )}
      <Field label="Endereço">
        <Input name="address" autoComplete="street-address" placeholder="Rua, número, complemento" maxLength={200}
          value={value.address} disabled={disabled}
          onChange={(event) => onChange("address", event.target.value)} />
      </Field>
      <Field label="Bairro">
        <Input name="neighborhood" maxLength={100} value={value.neighborhood} disabled={disabled}
          onChange={(event) => onChange("neighborhood", event.target.value)} />
      </Field>
      <div className={value.livesAbroad ? "" : "grid grid-cols-[minmax(0,1fr)_64px] gap-3"}>
        <Field label="Cidade">
          <Input name="city" autoComplete="address-level2" maxLength={100} value={value.city} disabled={disabled}
            onChange={(event) => onChange("city", event.target.value)} />
        </Field>
        {!value.livesAbroad && (
          <Field label="UF" error={errors.state}>
            <Input name="state" autoComplete="address-level1" maxLength={2} className="[&_input]:font-mono [&_input]:uppercase"
              value={value.state} disabled={disabled}
              onChange={(event) => onChange("state", event.target.value.toUpperCase())} />
          </Field>
        )}
      </div>
      {withVehicle && (
        <>
          <Field label="Profissão">
            <Input name="profession" autoComplete="organization-title" maxLength={100} value={value.profession} disabled={disabled}
              onChange={(event) => onChange("profession", event.target.value)} />
          </Field>
          <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-3">
            <Field label="Automóvel">
              <Input name="automovel" value={value.automovel} disabled={disabled}
                onChange={(event) => onChange("automovel", event.target.value)} />
            </Field>
            <Field label="Placa">
              <Input name="placa" className="[&_input]:font-mono [&_input]:uppercase" value={value.placa} disabled={disabled}
                onChange={(event) => onChange("placa", event.target.value)} />
            </Field>
          </div>
        </>
      )}
    </div>
  );
}
