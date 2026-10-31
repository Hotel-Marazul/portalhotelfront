## ADDED Requirements

### Requirement: Cadastro de tarifas especiais e pacotes

O sistema SHALL permitir que somente `admin` crie, edite, desative e reative planos comerciais na tela Tarifas. Cada plano MUST ter nome livre, modalidade `daily` ou `package`, período civil com ano explícito, situação e versão. Os preços MUST ser registrados por categoria ativa, regime de alimentação e ocupação solteiro/casal, com valor positivo e até duas casas decimais. A recepção SHALL consultar e selecionar os planos ativos em reservas.

#### Scenario: Cadastro com nome escolhido pelo gerente
- **WHEN** o gerente cadastra uma diária especial chamada “Ano Novo 2026/2027” com período e preços válidos
- **THEN** o plano é persistido e aparece entre as opções de tarifas especiais
- **AND** o preço padrão da categoria permanece igual

#### Scenario: Recepção tenta alterar o catálogo
- **WHEN** um usuário `receptionist` envia uma criação ou edição de plano
- **THEN** o backend responde 403, mesmo que a chamada não venha pela tela

#### Scenario: Edição concorrente
- **WHEN** o gerente tenta salvar uma versão que já foi alterada
- **THEN** o backend responde 409 e exige recarregar o plano antes de salvar

### Requirement: Plano comercial e alimentação independentes

O sistema SHALL permitir combinar um plano comercial com `breakfast` ou `half_board`, quando existir preço cadastrado para a combinação. Os identificadores do plano e do regime MUST permanecer distintos. Um valor ausente MUST impedir a cotação daquela combinação, sem reaproveitar o preço de outro regime ou categoria. As regras atuais de ocupação solteiro/casal e hóspedes adicionais MUST ser preservadas.

#### Scenario: Ano Novo com meia pensão
- **WHEN** a recepção seleciona Ano Novo, categoria Luxo e meia pensão
- **THEN** o backend usa o preço dessa combinação
- **AND** não usa automaticamente a tarifa de só café

#### Scenario: Combinação sem preço
- **WHEN** o plano não tem valor para a ocupação e o regime solicitados
- **THEN** o sistema explica que falta tarifa cadastrada e não permite salvar a reserva com um total presumido

### Requirement: Cálculo de diária especial

Para um plano `daily`, o backend SHALL multiplicar a tarifa-base pelo número de noites civis. Todas as noites MUST estar dentro do período `[início, fim)`, permitindo saída na data final. O mínimo de noites SHALL ser opcional e valer somente para o plano escolhido; sua ausência MUST manter a regra de pelo menos uma noite. Um plano solicitado fora das condições MUST ser recusado, sem troca silenciosa pela tarifa padrão.

#### Scenario: Diária especial aplicada ao período
- **WHEN** uma diária sintética de R$ 700,00 é selecionada para três noites elegíveis, sem adicionais e sem desconto
- **THEN** o valor-base é R$ 2.100,00

#### Scenario: Parte da estadia fora do período
- **WHEN** uma das noites solicitadas fica fora da validade do plano escolhido
- **THEN** a cotação é recusada com motivo visível
- **AND** o sistema não divide automaticamente a reserva entre a tarifa especial e a padrão

### Requirement: Cálculo de pacote fechado

Um plano `package` SHALL definir entrada e saída exatas e um preço-base único para esse período. O backend MUST aplicar esse valor uma única vez, sem multiplicá-lo pelas noites nem convertê-lo em diária artificial. A interface SHALL mostrar nome do pacote, datas, noites, valor-base, adicionais, desconto e total. Extensões, encurtamento e combinação com noites extras ficam fora da primeira versão.

#### Scenario: Pacote de cinco noites
- **WHEN** um pacote sintético com base de R$ 3.000,00 é selecionado para suas cinco noites exatas, sem adicionais e sem desconto
- **THEN** o valor-base e o total são R$ 3.000,00
- **AND** o sistema não cobra R$ 15.000,00 nem apresenta R$ 600,00 como diária contratada

#### Scenario: Datas diferentes do pacote
- **WHEN** a reserva solicitada começa ou termina em outra data
- **THEN** o pacote não pode ser aplicado e a tela explica as datas exigidas

### Requirement: Adicionais e descontos determinísticos

Os novos planos SHALL usar, nesta primeira versão, as regras de idade operacionais aplicáveis à categoria. Adicionais `per_daily` MUST ser cobrados pelas noites civis e `per_stay` uma única vez por hóspede elegível. Descontos MUST respeitar os controles atuais de autorização, motivo e limite do subtotal. Capacidade e bloqueio de inventário MUST permanecer independentes do preço escolhido. A primeira versão MUST recusar combinar um plano especial com `dailyRateOverride`.

#### Scenario: Adicional em pacote fechado
- **WHEN** um pacote sintético de R$ 3.000,00 por cinco noites tem um hóspede adicional elegível com regra de R$ 120,00 por diária
- **THEN** o total antes de desconto é R$ 3.600,00
- **AND** o subtotal distingue R$ 3.000,00 de base e R$ 600,00 de adicionais

#### Scenario: Taxa única em pacote
- **WHEN** o pacote tem um adicional elegível com regra de R$ 100,00 por hospedagem
- **THEN** o acréscimo é R$ 100,00, independentemente da quantidade de noites do pacote

### Requirement: Escolha explícita e cotação atualizada

Na criação ou edição financeira da reserva, a recepção SHALL escolher a tarifa padrão ou um plano compatível. Havendo mais de um plano elegível, o sistema MUST apresentar as opções sem selecionar automaticamente o mais barato, o mais recente ou o de nome parecido. A cotação SHALL informar a versão do plano aplicada; a gravação MUST conferir a versão e as condições no backend. Mudanças de plano, datas, categoria, regime ou hóspedes MUST invalidar o total anterior na tela enquanto uma nova cotação é obtida.

#### Scenario: Mais de um plano elegível
- **WHEN** existem dois planos ativos para a mesma categoria e período
- **THEN** a recepção escolhe qual deles aplicar antes de cotar seu valor

#### Scenario: Preço muda entre cotação e gravação
- **WHEN** a versão do plano muda depois da cotação apresentada e antes da criação da reserva
- **THEN** a gravação responde 409 e pede nova cotação
- **AND** não salva silenciosamente um total diferente do que foi apresentado

### Requirement: Snapshot e compatibilidade financeira

Cada reserva precificada por um plano SHALL guardar snapshot com identificador, versão, nome, modalidade, período, categoria, regime, ocupação, base, noites, adicionais, desconto e total. Ler uma reserva MUST usar o snapshot persistido. Editar somente dados não financeiros MUST preservar seu preço, inclusive após alteração ou desativação do plano. Alterar dados financeiros SHALL obter nova cotação e revisão explícita. O contrato de preço MUST representar pacotes sem simular uma diária. Reservas antigas e chamadas sem plano MUST manter o comportamento atual.

#### Scenario: Plano editado depois de uma venda
- **WHEN** o gerente altera o preço ou desativa um plano já vendido
- **THEN** a reserva existente mantém seu total e o nome/condições originais no histórico
- **AND** o plano desativado não aparece para novas escolhas

#### Scenario: Identificação do acompanhante é completada
- **WHEN** a recepção altera somente o nome de um acompanhante de uma reserva com pacote
- **THEN** o preço e o snapshot permanecem iguais

#### Scenario: Reserva padrão legada
- **WHEN** um consumidor cria uma reserva sem selecionar plano comercial
- **THEN** continuam valendo o contrato atual de só café/meia pensão e as regras atuais da categoria
- **AND** as datas informativas antigas da categoria não passam a bloquear reservas por efeito desta mudança

### Requirement: Cotação operacional para o WhatsApp

O backend SHALL disponibilizar aos fatos operacionais do WhatsApp os nomes, períodos e preços de planos compatíveis calculados pelo mesmo serviço de cotação. A IA MUST NOT criar preços, escolher um plano entre opções ambíguas nem tratar valores de texto livre da Base do hotel como cotação. Respostas rápidas existentes SHALL continuar sujeitas à revisão humana e não ganham atualização automática de preços por esta mudança.

#### Scenario: Hóspede pergunta sobre Carnaval
- **WHEN** há um pacote ativo compatível com datas, categoria e composição informadas
- **THEN** o backend fornece uma cotação identificada pelo nome do pacote e modalidade de cobrança
- **AND** a IA pode apresentar esses fatos sem calcular o total por conta própria

## Implementation Context

- UI: `frontend/src/app/categoria/` e componentes de tarifas; formulários e resumos de reserva em `frontend/src/components/nova-reserva/`, `frontend/src/components/reserva/` e `frontend/src/components/reservations/`.
- API: novo módulo `backend/src/modules/rate-plans/`, registrado em `backend/src/routes/index.ts`, com rotas `/api/rate-plans` e paginação. Valores e nomes de campos em camelCase, enums compatíveis com os contratos existentes.
- Domínio: `backend/src/utils/reservation.ts`, rotas/schemas de reservas, modelos e persistência em PostgreSQL; migração aditiva e versionada, sem apagar dados históricos.
- Integrações: `backend/src/modules/whatsapp/facts.service.ts` e DTOs TypeScript; contratos Python somente se o formato dos fatos operacionais exigir.
- Exemplo de contrato proposto: `{"name":"Ano Novo 2026/2027","billingMode":"daily","validFrom":"2026-12-31","validUntil":"2027-01-06","minimumNights":5}`. Valores comerciais reais serão cadastrados pelo hotel, não pela migração.

## Verification Strategy

- Funções puras: datas civis e virada do ano; diária versus pacote; adicionais por diária/estadia; ocupação; desconto; moeda sem frações de centavo.
- Integração PostgreSQL/HTTP em banco isolado: autorização, versão concorrente, cotação/gravação, snapshot, rollback, idempotência e proteção contra overbooking. Nenhuma reserva de teste no banco operacional.
- Navegador autenticado: gerente cadastra os dois tipos; recepção escolhe plano/regime, vê o total correto e recebe erros claros; mudança de seleção não mostra cotação antiga; alteração de plano não muda reserva histórica.
- Comandos existentes: `cd backend && npm run build`; `cd backend && npm test`; `cd backend && npm run test:integration:db` no ambiente isolado do runner; `cd frontend && npm run lint`; `cd frontend && npm run build`; testes de frontend pertinentes conforme scripts do projeto; `openspec validate add-flexible-rate-plans --strict`; `git diff --check`; `graphify update .` após a implementação.

## Boundaries

- Always: validação e cálculo no backend, SQL parametrizado, permissão administrativa no catálogo, snapshot/auditoria, edição compatível e testes financeiros em banco isolado.
- Review before implementation: fluxo de pacote com datas exatas e uso das regras de adicionais existentes. O usuário já confirmou as duas modalidades; esta revisão não solicita autorização para cadastrar valores reais.
- Never: inventar valores, migrar reservas para outro preço automaticamente, apagar histórico, aceitar total calculado pelo browser/modelo, modificar status/pagamentos como efeito da escolha de tarifa ou permitir overbooking.
