# Tarifas especiais e pacotes de hospedagem

## Why

Hoje os preços de só café e meia pensão ficam em campos fixos da categoria. O hotel precisa cadastrar outros preços comerciais, como Ano Novo, Carnaval ou uma promoção, sem substituir o preço padrão. O usuário confirmou em 31/10/2026 que precisa tanto de diárias especiais quanto de pacotes com preço fechado.

## What Changes

- Em **Tarifas**, o gerente ganha **Tarifas especiais e pacotes → Novo**.
- Cada cadastro tem nome livre, período com ano explícito, modalidade de cobrança, categorias, regimes de alimentação e valores de solteiro/casal disponíveis.
- **Diária especial:** valor por noite dentro do período, com mínimo de noites opcional.
- **Pacote fechado:** valor-base único para uma entrada e saída definidas. O pacote não é multiplicado pelo número de noites.
- Na reserva, a recepção escolhe **Tarifa padrão** ou um dos planos compatíveis com as datas e o quarto, além de só café ou meia pensão.
- O backend calcula base, adicionais e desconto; a tela mostra o detalhamento. A origem, versão e condições do preço ficam no snapshot da reserva.
- Desativar ou editar um plano não altera o preço das reservas existentes.
- O WhatsApp consulta os valores pelo mesmo serviço de cotação; a IA não determina o preço.

## Capabilities

### New Capabilities

- `flexible-rate-plans`: cadastrar e aplicar tarifas comerciais com cobrança diária ou por pacote, preservando o histórico financeiro.

## Impact

Banco e backend: catálogo de planos e preços por categoria; API autenticada; cálculo e snapshots de cotação/reserva; fatos operacionais do WhatsApp. Frontend: tela Tarifas, seleção e resumo de preço na criação, edição e leitura de reservas.

O comportamento atual da tarifa padrão deve ser preservado. No código atual, `rate_valid_from` e `rate_valid_until` da categoria são informativos; a nova validade obrigatória pertence aos novos planos e não muda retroativamente a tarifa padrão.

## Non-goals

- Criar automaticamente tarifas reais de Ano Novo ou Carnaval, inventar valores ou renovar períodos anualmente.
- Alterar reservas existentes, regras de idade, capacidade ou proteção contra overbooking.
- Acrescentar novos regimes de alimentação, empilhar promoções, misturar pacote e noites extras ou trocar de plano automaticamente.
- Sincronizar textos estáticos de respostas rápidas ou permitir que a IA grave preços/reservas.

## Status

Implementação em andamento após confirmação do usuário para as duas modalidades e pedido de execução. Pacote com entrada/saída definidas, adicionais conforme as regras de idade existentes e escolha explícita pela recepção.
