"use client";

import { formatPhone } from "../../utils/format";
import React, { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import { inactiveDuplicateId } from "../../utils/deactivation";
import ReactivateDuplicateDialog from "../cadastros/ReactivateDuplicateDialog";
import Button from "../ui/Button";
import Sheet from "../ui/Sheet";
import { toast } from "../ui/Toast";
import ClientFields from "../nova-reserva/ClientFields";
import {
  clientPayload,
  emptyClientForm,
  validateClientForm,
  type ClientFormData,
  type ClientFormErrors,
} from "../nova-reserva/nova-reserva-data";

export interface HospedeInitialValues {
  fullName?: string;
  cpf?: string;
  email?: string;
  fone?: string;
  automovel?: string;
  placa?: string;
  address?: string;
  city?: string;
  state?: string;
  profession?: string;
  cep?: string;
  neighborhood?: string;
  livesAbroad?: boolean;
  country?: string;
}

export interface HospedeSuccessClient {
  id: string;
  fullName: string;
  cpf: string;
  email: string;
  fone: string;
}

interface ModalAdicionarHospedeProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (client?: HospedeSuccessClient) => void;
  mode: "adicionar" | "editar" | "excluir";
  hospedeId?: string;
  initialValues?: HospedeInitialValues;
}

export default function ModaAdicionarlHospede({
  open,
  onClose,
  onSuccess,
  mode,
  hospedeId,
  initialValues,
}: ModalAdicionarHospedeProps) {
  const formId = useId();
  const [formData, setFormData] = useState<ClientFormData>(emptyClientForm);
  const [errors, setErrors] = useState<ClientFormErrors>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const formMode = mode === "editar" ? "editar" : "adicionar";

  // Carrega o cadastro ao editar; ao adicionar, parte dos valores iniciais.
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setLoadError(null);
    if (mode === "editar" && hospedeId) {
      let cancelled = false;
      setFormData(emptyClientForm);
      setLoading(true);
      apiClient.get(`/api/client/${hospedeId}`)
        .then(({ data }) => {
          if (cancelled) return;
          setFormData({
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
          });
        })
        .catch((error) => {
          if (!cancelled) setLoadError(apiErrorMessage(error, "Erro ao carregar dados do hóspede."));
        })
        .finally(() => { if (!cancelled) setLoading(false); });
      return () => { cancelled = true; };
    }
    if (mode === "adicionar") {
      setFormData({
        fullName: initialValues?.fullName ?? "",
        cpf: initialValues?.cpf ?? "",
        email: initialValues?.email ?? "",
        fone: formatPhone(initialValues?.fone),
        automovel: initialValues?.automovel ?? "",
        placa: initialValues?.placa ?? "",
        address: initialValues?.address ?? "",
        city: initialValues?.city ?? "",
        state: initialValues?.state ?? "",
        profession: initialValues?.profession ?? "",
        cep: initialValues?.cep ?? "",
        neighborhood: initialValues?.neighborhood ?? "",
        livesAbroad: initialValues?.livesAbroad ?? false,
        country: initialValues?.country ?? "",
      });
    }
  }, [open, mode, hospedeId, initialValues?.fullName, initialValues?.cpf, initialValues?.email, initialValues?.fone, initialValues?.automovel, initialValues?.placa, initialValues?.address, initialValues?.city, initialValues?.state, initialValues?.profession, initialValues?.cep, initialValues?.neighborhood, initialValues?.livesAbroad, initialValues?.country]);

  const handleChange = (field: keyof ClientFormData, value: string | boolean) => {
    setFormData((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => (previous[field] ? { ...previous, [field]: undefined } : previous));
  };

  const [inactiveDuplicate, setInactiveDuplicate] = useState<string | null>(null);

  const handleSubmit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (loading) return;
    const found = validateClientForm(formData, formMode);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setLoading(true);
    try {
      let createdClient: HospedeSuccessClient | undefined;
      const payload = clientPayload(formData, formMode);
      if (mode === "editar" && hospedeId) {
        await apiClient.put(`/api/client/${hospedeId}`, payload);
        toast.success("Hóspede atualizado com sucesso!");
      } else {
        const response = await apiClient.post<HospedeSuccessClient>("/api/client/create", payload);
        createdClient = response.data;
        toast.success("Hóspede cadastrado com sucesso!");
      }
      onSuccess?.(createdClient);
      onClose();
    } catch (error) {
      const duplicate = mode === "editar" ? null : inactiveDuplicateId(error);
      if (duplicate) setInactiveDuplicate(duplicate);
      else toast.error(apiErrorMessage(error, "Erro ao salvar hóspede."));
    } finally {
      setLoading(false);
    }
  };

  const titulo = mode === "editar" ? "Editar hóspede" : mode === "excluir" ? "Excluir hóspede" : "Adicionar hóspede";

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title={titulo}
      description="Para reservar, informe nome e telefone. Complete os demais dados no check-in."
      closeLabel="Fechar cadastro de hóspede"
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>Cancelar</Button>
          <Button variant="primary" type="submit" form={formId} disabled={loading || Boolean(loadError)}>
            {loading && <Loader2 aria-hidden="true" className="animate-spin" />}
            {mode === "editar" ? "Salvar alterações" : "Adicionar hóspede"}
          </Button>
        </>
      )}
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {loadError && <p role="alert" className="m-0 text-[13px] text-danger">{loadError}</p>}
        <ClientFields value={formData} onChange={handleChange} errors={errors} withVehicle disabled={loading && mode === "editar" && !formData.fullName} />
      </form>
      <ReactivateDuplicateDialog
        kind="client"
        duplicateId={inactiveDuplicate}
        onClose={() => setInactiveDuplicate(null)}
        onReactivated={() => { onSuccess?.(); onClose(); }}
      />
    </Sheet>
  );
}
