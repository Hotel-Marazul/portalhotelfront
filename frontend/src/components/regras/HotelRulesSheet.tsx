"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Sheet from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { MAX_RULES, cleanRules, rulesError } from "./regras-data";

interface HotelRulesSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Regras que o hóspede lê e aceita na ficha de entrada. Só o Gerente e o Administrador abrem este painel.
export default function HotelRulesSheet({ open, onOpenChange }: HotelRulesSheetProps) {
  const [rules, setRules] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRules(null);
    setError(null);
    setLoadError(null);
    apiClient.get<{ rules: string[] }>("/api/hotel-rules")
      .then((response) => { if (!cancelled) setRules(response.data.rules.length ? response.data.rules : [""]); })
      .catch((err) => { if (!cancelled) setLoadError(apiErrorMessage(err, "Não foi possível carregar as regras.")); });
    return () => { cancelled = true; };
  }, [open]);

  function change(index: number, value: string) {
    setRules((current) => current?.map((rule, i) => (i === index ? value : rule)) ?? null);
    setError(null);
  }

  async function save() {
    if (!rules) return;
    const problem = rulesError(rules);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      const response = await apiClient.put<{ rules: string[] }>("/api/hotel-rules", { rules: cleanRules(rules) });
      setRules(response.data.rules);
      toast.success("Regras salvas. As fichas já assinadas mantêm as regras da época.");
      onOpenChange(false);
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível salvar as regras."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { if (!busy) onOpenChange(next); }}
      title="Regras do hotel"
      description="Aparecem na ficha de entrada que o hóspede assina no check-in. Uma regra por linha."
      footer={(
        <>
          <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variant="primary" disabled={busy || !rules} onClick={() => void save()}>{busy ? "Salvando…" : "Salvar regras"}</Button>
        </>
      )}
    >
      {loadError && <p role="alert" className="m-0 text-danger">{loadError}</p>}
      {!rules && !loadError && <p className="m-0 text-fg-3">Carregando…</p>}
      {rules && (
        <div className="flex flex-col gap-3">
          <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Regras do hotel">
            {rules.map((rule, index) => (
              <li key={index} className="flex items-center gap-2">
                <span aria-hidden="true" className="w-5 shrink-0 text-right font-mono text-xs text-fg-3">{index + 1}</span>
                <Input
                  value={rule}
                  onChange={(event) => change(index, event.target.value)}
                  aria-label={`Regra ${index + 1}`}
                  maxLength={300}
                  placeholder="Ex.: Silêncio depois das 22h."
                  className="flex-1"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remover regra ${index + 1}`}
                  disabled={busy || rules.length === 1}
                  onClick={() => setRules(rules.filter((_, i) => i !== index))}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ol>
          <span>
            <Button size="sm" variant="outline" disabled={busy || rules.length >= MAX_RULES} onClick={() => setRules([...rules, ""])}>
              <Plus aria-hidden="true" />
              Adicionar regra
            </Button>
          </span>
          {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}
