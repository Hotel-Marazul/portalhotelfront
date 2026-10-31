## Modelo e contrato

`rate_plans` guarda nome, daily/package, datas civis explícitas, mínimo de noites, situação e versão. `rate_plan_prices` vincula valor à categoria, alimentação e ocupação. Catálogo nasce vazio, sem inventar valores comerciais.

GET /api/rate-plans é autenticado. POST e PUT /api/rate-plans/:id exigem admin; PUT usa versão otimista e transação para substituir preços. Desativação/reativação usa o mesmo PUT versionado, sem apagar histórico.

Reservas e cotações aceitam ratePlanId e ratePlanVersion. Omissão mantém o plano já salvo na edição; null volta à tarifa padrão. Planos não podem se combinar com diária manual. A criação inclui o plano no fingerprint de idempotência.

## Cálculo e persistência

A função central calcula noites civis no fuso do hotel, valida combinação exata e período, e aplica adicionais existentes. Diária: amount × noites. Pacote: amount uma vez, entrada/saída exatas. baseTotal registra a base; dailyRate é null para pacote, sem diária artificial. priceSource permanece catalog/manual por compatibilidade; ratePlan discrimina o catálogo especial no snapshot JSON.

Snapshot inclui id/versão/nome/modalidade/datas/categoria/valor, baseTotal, noites, adicionais, alimentação, desconto e total. O hash financeiro preserva snapshots em edição sem alteração de preço. Mudança financeira exige plano ativo e versão atual; criação/edição mantêm lock compartilhado no plano até commit.

## Interface

Componentes e tokens existentes: seção em Tarifas e Sheet com cadastro por categoria, café/meia pensão e individual/casal. Campos vazios significam combinação não oferecida. Nova reserva e edição têm seleção explícita; tarifa padrão permanece opção inicial. Pacotes são exibidos como preço fechado nos resumos. Não há escolha automática pelo menor preço.

## WhatsApp

Os fatos consultivos incluem totais dos planos compatíveis, calculados pela mesma função de reserva. A IA não grava preço nem altera reservas. Respostas rápidas estáticas não são modificadas automaticamente.
