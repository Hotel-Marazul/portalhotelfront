## Why

A Gestão do gerente ficou com quatro números e as barras de ocupação, porque o `redesign-portal-interface` só usou rotas que já existiam. O canvas aprovado (`Gestao.dc.html`) mostra diária média, RevPAR, receita por dia contra a meta e o ano anterior, números por categoria, ocupação já reservada e "Merece sua atenção". Nada disso tem dado no backend.

## What Changes

- Rotas novas em `/api/management/*`, só para `admin`, com os números do mês escolhido: receita por noite, ocupação, diária média, RevPAR, a receber e vencido. Também trazem a série por dia, os números por categoria, a comparação com o mês anterior e com o mesmo mês do ano anterior (só quando há dado), a ocupação já reservada das próximas 5 semanas e os alertas.
- Meta de receita mensal gravada no banco e editada pelo gerente na própria Gestão.
- Exportação em CSV do mês escolhido, por dia e por categoria.
- Gestão no frontend refeita conforme o canvas, com navegação de mês por setas, do mês da primeira reserva até 12 meses à frente.
- "Merece sua atenção" com os quatro alertas do canvas: próximo mês fraco, saldo vencido, diária de categoria em queda e tarifa sazonal chegando. O primeiro leva a Tarifas, sem proposta da IA.

A `revenue-summary` e o `/dashboard` não mudam. Lá a receita continua entrando pelo mês do check-in.

## Capabilities

### New Capabilities

- `management-metrics`: números de gestão do gerente (receita por noite, ocupação, diária média, RevPAR, a receber, por categoria, já reservado, meta, alertas e exportação) e a tela Gestão que os mostra.

### Modified Capabilities

(nenhuma)

## Impact

- **Banco:** tabela nova `management_revenue_goals` (mês, valor, autor, data). Nenhum dado existente muda.
- **Backend:** módulo novo `modules/management/` registrado em `routes/index.ts`, schema em `db/management-goals-schema.ts` chamado no `init.ts`. Não mexe em `reservations.routes.ts`.
- **Frontend:** `app/gestao/page.tsx` e `components/gestao/`.
- **Testes:** integração do backend em `tests/integration/management-metrics.test.ts`; regras da tela em `frontend/tests/gestao-data.test.mjs`.
- **Fora:** proposta de tarifa pela IA, tela Relatórios, seletor de semana, trimestre e ano, importação de histórico.
