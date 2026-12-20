---
tags: [dominio, reservas, pricing, regras-negocio]
---

# Reservas — Regras de Negócio

## Fonte de verdade e datas

O PostgreSQL é a fonte de verdade. O backend normaliza datas civis no fuso
`HOTEL_TIMEZONE` (padrão `America/Sao_Paulo`): check-in sem horário ocorre às
14:00 e check-out às 12:00. Noites são a diferença entre as datas civis, não a
duração em segundos.

A hospedagem ocupa o intervalo `[check_in, check_out)`. Portanto, uma saída e
uma entrada no mesmo dia podem ser adjacentes. `Cancelada` não bloqueia o
quarto; os demais status bloqueiam o intervalo e a constraint PostgreSQL
`reservations_no_overlapping_stays` é a defesa final contra sobreposição.

## Ciclo de vida

As únicas transições são:

```text
Pendente → Confirmada → EmAndamento → Concluída
    └──────────────→ Cancelada
Confirmada ────────→ Cancelada
```

`POST /api/reservations/:id/transitions` exige `version` e registra autoria.
`EmAndamento`, `Concluída` e `Cancelada` são estados terminais para o fluxo de
cancelamento comum. `EmAndamento` só começa dentro do intervalo da estadia.
Reservas pendentes ou confirmadas vencidas são exceções operacionais expostas
em consultas; nenhum job altera o status silenciosamente.

A criação inicia em `Pendente`. Somente `admin` pode criar diretamente em
`Confirmada`, informando justificativa. O `PUT` altera dados da reserva, não o
status; status usa o comando de transição.

- **Concluir hospedagem (2026-12-20):** o portal sempre pede confirmação, com o
  nome do titular, o quarto e a data do check-out. Antes do dia do check-out, no
  fuso do hotel, destaca "Saída antecipada". O saldo em aberto aparece na mesma
  janela. Com consumo sem termo, o termo vem antes da confirmação. Não existe
  reabrir: concluída não volta para Hospedada.
- **Trocar o quarto:** pela edição da reserva (campo Quarto) ou arrastando no mapa
  da Agenda. Valor manual continua igual na troca; na edição, valor de tabela é
  recalculado pelo novo quarto e a cotação avisa antes de salvar se o quarto está
  ocupado.
- **Reserva concluída pode ser editada (2026-12-20):** quarto, datas, acompanhantes
  e valor, por todos os perfis, sempre com o motivo ("Por que está alterando uma
  reserva já concluída?"), que vai para o histórico. A reserva continua concluída e
  nenhum extrato é reenviado; a recepção usa "Enviar" se precisar. Cancelada
  continua sem edição.

## Cancelamento e histórico

`POST /api/reservations/:id/cancel` e a rota legada
`DELETE /api/Reservations/:id` executam cancelamento lógico, nunca `DELETE` da
reserva. O comando exige versão, motivo e registra evento append-only com
ator, estado anterior/novo, motivo, correlação e instante. Hóspedes, pagamentos,
preço e datas permanecem no histórico.

## Desativar em vez de excluir

Hóspede, quarto e categoria nunca são apagados do banco, porque reservas antigas,
relatórios e o histórico do WhatsApp apontam para eles. "Excluir" desativa:
`active = false`, com `deactivated_at` e `deactivated_by`.

- Só o `admin` desativa e reativa (`POST /api/{clients,rooms,categories}/:id/deactivate|reactivate`).
  As rotas `DELETE` legadas (`/client/:id`, `/Rooms/delete/:id`, `/Categories/delete/:id`) também só desativam.
- Travas (409): hóspede com reserva futura ou em casa, quarto com reserva futura ativa,
  categoria com quarto ativo. Quarto de categoria desativada não pode ser reativado.
- Desativado some de tudo que oferece escolha: listas da recepção, disponibilidade,
  resumo de quartos, ocupação, agenda, vínculo de contato e preços e disponibilidade da IA.
  Cotação e criação de reserva com ele respondem 400. A edição de uma reserva que já
  o usava continua permitida.
- O histórico não filtra: detalhe e lista de reservas, relatórios e receita mostram o nome.
- CPF, número de quarto e nome de categoria continuam únicos, inclusive contra
  desativados. Recadastrar um deles responde 409 com `details: { code: "inactive_duplicate", id }`,
  e a tela oferece reativar.
- O gerente vê os desativados no botão "Desativados" de cada tela (`includeInactive=true`,
  ignorado para a recepção).
- Apagar ou anonimizar dados a pedido do hóspede (LGPD) ainda não existe.

## Hóspedes, capacidade e preço

O cadastro inicial do hóspede exige somente nome e telefone. CPF, e-mail e
dados de veículo podem ser completados na edição do hóspede no check-in.
O CEP é opcional no cadastro e obrigatório para o check-in do titular. Ao ser
digitado, busca rua, bairro, cidade e UF (`GET /api/cep/:cep`: ViaCEP, com a
BrasilAPI de reserva; só o CEP sai do sistema). Quem mora fora do Brasil
dispensa CEP e UF, mas precisa do país no check-in.
CPF e e-mail, quando informados, continuam validados; CPF informado é único.
CPF ausente é `NULL` no banco e string vazia nos DTOs, permitindo vários
cadastros iniciais sem documento. Omissão ou vazio na edição preserva o CPF
existente, inclusive para a recepção que recebe o documento mascarado.
Esse cadastro permite criar uma reserva com quarto, datas e regras normais
de capacidade, preço e disponibilidade; não introduz um novo status de reserva.

O cliente principal não é armazenado em `reservation_guests`; `guests` contém
somente acompanhantes. O primeiro acompanhante completa a tarifa de casal e
os acompanhantes seguintes são adicionais pagos por regra de idade. O total
de pessoas é `1 + guests.length` e pode passar da capacidade do quarto em até
2 pessoas (`EXTRA_BED_LIMIT`), que dormem em colchão extra e são cobradas como
hóspede adicional pela regra de idade (decisão de 14/12/2026, change
`allow-extra-beds`). A nova reserva mostra "+N colchão" no quarto. A consulta de
disponibilidade da IA do WhatsApp continua presa à capacidade.

A diária manual (`dailyRateOverride`) é o total por noite do quarto para o grupo
todo: com ela, os adicionais por idade não são somados (a ocupação e as regras
de idade continuam registradas e validadas). Vale com ou sem tarifa especial; no
pacote, o valor manual é o total do pacote, mantidas as datas e o mínimo de
noites. O motivo do ajuste é obrigatório. Decisão de 14/12/2026, change
`manual-rate-as-room-total`.

Vários quartos para o mesmo hóspede e o mesmo período são reservados juntos na
nova reserva ("Adicionar outro quarto"): cada quarto tem ocupação, alimentação,
tarifa e preço próprios e vira uma reserva, ligada às outras pelo grupo. Todas são
criadas ou nenhuma. Cada uma tem a própria conta, check-in e cancelamento; o
detalhe mostra os quartos do grupo e o total e o saldo somados. Reserva parcial
não entra em grupo. Decisão de 14/12/2026, change `add-multi-room-booking`.
A regra de preço de cada adicional pago precisa existir e ser compatível com a
idade.

Quando parte dos hóspedes muda de quarto ou vai embora no meio da estadia, a
recepção **divide a estadia** no detalhe da reserva ("Dividir estadia"): escolhe a
data, quem muda e para onde (outro quarto ou "Sai do hotel"). A original fica até a
data com todos (mesmo número, pagamentos e histórico); quem fica no quarto e quem
muda ganham reservas próprias a partir da data, no mesmo grupo. Cada parte paga
pela própria ocupação (ex.: 4 adultos numa noite = casal + 2 adicionais; depois,
casal em cada quarto). O lado sem o titular original tem como titular um dos
próprios hóspedes. As partes herdam tarifa, alimentação e diária manual (que a
recepção pode ajustar) sem exigir de novo o mínimo de noites; o desconto fica na
original. Pacote não divide. Recepção e gerente dividem; as partes nascem com o
status da original. Hospedada: com data até hoje, a original conclui e as partes
já entram; com data futura, no dia a recepção clica em "Fazer a troca". A troca
não é chegada nem saída no painel do dia. O saldo do grupo é o total do grupo
menos tudo o que foi pago nele. Decisão de 15/12/2026, change `add-stay-split`.

Os nomes dos acompanhantes são opcionais na reserva e na confirmação: omissão
ou branco vira string vazia, sem gravar rótulos como se fossem nomes reais.
A quantidade de acompanhantes e as idades usadas na precificação continuam
obrigatórias. O fluxo de adultos da interface usa a faixa adulta (18) para
cotação; a identificação e a idade efetiva podem ser completadas na recepção.
Antes da transição para `EmAndamento` (check-in), todo acompanhante precisa de
nome, data de nascimento e CPF ou outro documento (RG, certidão, passaporte, em
texto). Com nascimento, a idade é calculada na data de entrada e substitui a
informada. Menor de 18 anos precisa do vínculo com o titular (ECA, art. 82):
filho(a), sob guarda ou tutela, pai ou mãe no grupo, ou autorização dos pais;
com autorização, a recepção marca "conferida" e o sistema grava quem e quando.
Com diária manual, completar acompanhantes não muda o valor. O CPF do
acompanhante sai mascarado; reenviar o mascarado (ou omitir) mantém o gravado.
Na reserva hospedada, só quem entra durante a estadia passa pela regra
completa; quem já estava continua exigindo só nome e idade (reservas
hospedadas antes de 14/12/2026). Nomes não podem ser apagados na hospedagem.
Completar somente os nomes preserva o snapshot de preço da reserva.

O preço é calculado pelo backend a cada criação/edição e gravado como snapshot:
quantidade de noites, tarifa (solteiro/casal), adicionais, subtotal, desconto,
origem e total. O cliente não envia `totalPrice`. Ajustes manuais exigem motivo
e autoria de usuário autorizado.

### Tarifas de verão e unidade conjugada

As categorias operacionais têm tarifa de casal com café (`couple_price`) e
tarifa de casal com meia pensão (`half_board_price`). O payload de reserva e
cotação aceita `mealPlan: breakfast | half_board`; omissão em nova reserva usa
café, e omissão na edição preserva o regime salvo. Sem tarifa de meia pensão
não se presume o valor do café. `rate_valid_from` é a primeira entrada válida;
`rate_valid_until` é o limite exclusivo das diárias, permitindo saída nessa data.
A temporada ativada é dezembro/2026 a fevereiro/2027; outras datas exigem tarifa
cadastrada. Nenhum mínimo de estadia foi ativado.

Regras da temporada são vinculadas por `tariff_catalog_code`/`catalog_code` e
selecionadas pelo backend pela idade: até dois anos grátis; três a cinco anos
R$100 por hóspede por hospedagem; seis a onze R$120 por diária; doze ou mais
R$200 por diária. `billing_basis=per_stay` compõe `additionalStayTotal`, sem
multiplicar por diárias; `per_daily` compõe `additionalDailyTotal`. As regras
legadas permanecem separadas. O snapshot completo fica em `pricing_snapshot`;
`pricing_input_hash` permite preservar a cotação quando os dados de precificação
não mudam, mesmo após alteração do catálogo. Consultas nunca recalculam preço.

O conjugado 115/116 é uma única unidade de inventário para até cinco pessoas,
aceitando também casal no 115 sozinho (capacidade individual de duas pessoas).
O 102 acomoda duas pessoas. Os demais quartos cadastrados nas quatro categorias
acomodam até quatro pessoas, conforme confirmação do hotel em 2026-10-27. `connected_room_number=116` compartilha o mesmo ID do
115, portanto uma reserva bloqueia os dois números. A tabela
`room_inventory_numbers` impede cadastrar o 116 como outra unidade, inclusive
em escritas concorrentes. Recepção e agenda exibem `displayNumber=115/116`.

### Tarifa das festas no orçamento do WhatsApp (2026-12-15)

Uma tarifa especial de diária pode ter período das festas (`festive_from` a
`festive_until`, datas de entrada, inclusivas) e "fim de semana de até N
diárias" (`weekend_max_nights`), cadastrados na tela de tarifas. O orçamento do
WhatsApp usa a tarifa especial quando a entrada cai no período das festas (vale
para a estadia inteira, mesmo que a saída passe do período) ou quando a estadia
tem até N diárias e inclui a noite de sexta ou de sábado. Terça a quinta e
estadias maiores usam a tarifa padrão. Isso só escolhe a tarifa da cotação
sugerida; a reserva continua com a tarifa que a recepção escolher.

Quando o hóspede pede uma categoria ("o simples, por favor"), a sugestão cota
essa categoria e mais uma alternativa: a de menor total de outra categoria com
vaga, no mesmo regime. Se a pedida não tiver vaga, diz isso e mostra as duas
mais baratas das outras (pedido de 2026-12-15). Nenhuma categoria é escondida
por ter sido pedida outra.

A sugestão mostra a diária detalhada: valor do casal (ou solteiro) + cada
adicional (ex.: criança de 11 anos R$ 120,00), a diária total e, por fim, o
total das diárias. Adicional por estadia aparece como "por estadia" e criança
grátis como "não paga". Até duas opções; o número de quartos livres só aparece
quando sobram 1 ou 2. Com preço, a sugestão pode ter até 450 caracteres.

## Pagamentos

Todo pagamento positivo exige chave de idempotência UUID. A reserva é bloqueada
antes da soma autoritativa; o valor não pode exceder o saldo no instante da
transação. Etapa e método são informativos e não promovem status.

Lançamentos são imutáveis. Correções usam a rota de reversão, que mantém o
pagamento original e grava um lançamento `reversal` negativo relacionado ao
original, com motivo e autoria. `totalPaid` e `balanceDue` são agregados pelo
backend em centavos; reservas legadas com excesso aparecem como
`financialException` e não são reparadas automaticamente.

## Consumos do hóspede

- **Item de consumo:** nome e preço, cadastrados pelo Gerente e pelo Administrador em
  Tarifas → Itens de consumo. Itens iniciais: Água mineral 500 ml (R$ 5,00), Coca-Cola
  lata 350 ml (R$ 7,00) e Coca-Cola 600 ml (R$ 10,00). Item não é apagado: desativado,
  some do lançamento. Mudar o preço fica no Histórico do Administrador.
- **Lançamento:** item e quantidade (1 a 99), lançado por qualquer perfil na aba
  Consumos da reserva ou pelo botão "Consumo" no Hoje. Só com a reserva **Hospedada**
  ou **Concluída** (frigobar conferido na saída). Guarda o nome e o preço do momento:
  mudar o preço depois não altera o que já foi lançado.
- **Cancelamento:** qualquer perfil cancela com motivo. O lançamento fica listado como
  cancelado, com quem e quando, e sai da conta. Não volta.
- **Conta da reserva:** diárias (`total_price`) + consumos não cancelados. É a base do
  saldo, do limite de pagamento e do "a receber" da Gestão e do Financeiro. A receita,
  a diária média e o RevPAR continuam só com as diárias. Pagar o consumo é um
  pagamento comum na aba Pagamentos.
- Lançamento e cancelamento ficam no histórico da reserva (`consumption_added` e
  `consumption_cancelled`). Não há estoque.

## Extrato da estadia e termo de consumos

- **Extrato da estadia:** PDF de um quarto com hóspede (CPF completo do titular),
  estadia, diárias, consumos não cancelados, pagamentos e saldo. Sai na reserva
  **Hospedada** ou **Concluída** pelo botão "Baixar extrato" ou "Enviar extrato". Ao
  concluir o check-out, o portal manda o extrato final pelo WhatsApp do hotel sozinho;
  se não conseguir (WhatsApp desligado, sem telefone), avisa e a recepção reenvia pela
  reserva. Não há envio por e-mail.
- **Termo de reconhecimento de consumos:** texto no fim do extrato em que o titular
  declara que conferiu os consumos e o valor total. Só existe quando há consumo.
  O hóspede assina com o dedo no próprio celular, pelo link enviado no WhatsApp ou pelo
  QR code na tela da recepção ("Pedir assinatura"). O link vale 24 horas e uma vez só.
  Ao assinar, o hóspede recebe na hora o extrato assinado pelo WhatsApp; o extrato
  final vai de novo na conclusão do check-out.
- **Check-out com consumo:** só conclui com o termo assinado ou com "Hóspede não
  assinou" e o motivo (3 a 300 caracteres), que vai para o histórico e para o extrato.
  Lançar ou cancelar consumo depois da assinatura invalida o termo ("Consumo mudou:
  assinar de novo"). As diárias já são pagas no check-in; o termo trata só dos consumos.

## Ficha de entrada e regras do hotel

- **Ficha de entrada:** documento que o **titular** assina no check-in, no balcão, no
  dia da entrada. Mostra o hotel, o titular (nome, CPF completo, telefone, e-mail,
  endereço, profissão, veículo), os acompanhantes (nome, idade e vínculo dos menores,
  **sem** documento), quarto, datas, noites, total das diárias, total pago, as regras do
  hotel, a autorização de uso dos dados (LGPD, frase fixa) e a declaração do titular.
  Acompanhantes não assinam. Não substitui a FNRH oficial.
- **Assinatura:** "Pedir assinatura da ficha" na reserva **Confirmada**, só a partir do
  dia da entrada e com os dados do check-in completos (CEP ou país do titular,
  documentos dos acompanhantes). O link vai pelo WhatsApp do hotel e aparece em QR code;
  vale 24 horas e uma vez só ("Reenviar link pelo WhatsApp" manda o mesmo link). O
  titular confere no celular; se algo estiver errado, fala na recepção, que corrige na
  hora e pede de novo. Ao assinar, recebe a ficha assinada em PDF pelo WhatsApp.
- **Check-in:** só conclui com a ficha assinada ou com "Titular não assinou" e o motivo
  (3 a 300 caracteres), que vai para o histórico e para a ficha ("Não assinado: motivo").
  A recusa nunca trava o check-in. Corrigir um dado da ficha (cadastro do titular,
  acompanhantes, quarto, datas ou total) derruba a assinatura ("Dados mudaram: assinar
  de novo"); um pagamento depois **não** derruba. A divisão de estadia não pede ficha.
- **Hóspede já hospedado:** quem entrou antes da ficha existir (19/12/2026) ou não quis
  assinar no check-in pode assinar durante a estadia: "Pedir assinatura da ficha" aparece
  na reserva **Hospedada** enquanto a ficha não estiver assinada. Mesmo link, mesmo
  envio do PDF. O check-out invalida o link em aberto e não exige a ficha. Na reserva
  hospedada, o botão do termo de consumos se chama "Pedir assinatura do termo".
- **CPF:** Recepção, Gerente e Administrador veem o CPF inteiro do titular e dos
  acompanhantes em todas as telas (o mesmo que sai nos PDFs) e buscam por parte dele.
  O assistente de IA não recebe CPF.
- **A ficha assinada é um retrato:** o PDF mostra as regras e o pago do momento da
  assinatura, mesmo que o gerente mude as regras depois.
- **Regras do hotel:** o Gerente e o Administrador editam em Tarifas → "Regras do
  hotel" (1 a 30 regras, 3 a 300 caracteres cada); a mudança vai para o Histórico do
  Administrador. A recepção só lê. Regras iniciais: check-in a partir das 14h e
  check-out até as 12h; entrada pela manhã quando o quarto já estiver liberado; não
  aceitamos animais de estimação.

## Consultas e indicadores

Listas de reservas e clientes usam `page`/`pageSize` com teto, total e ordenação
estável. Filtros de data tratam o limite final como inclusivo civil, convertendo
o dia seguinte para o limite SQL exclusivo. Disponibilidade valida
`guestCount`, manutenção, status bloqueante e intervalo `[)`.

Uma reserva parcial pode bloquear quarto e período com hóspede responsável já
cadastrado, mantendo tarifa, alimentação e ocupação sem preenchimento. A API
marca `detailsPending`, registra total zero como valor ainda não definido e
impede o check-in até esses dados serem informados. Ao completar a reserva, a
edição precisa enviar hóspedes e alimentação; o backend então calcula e grava o
preço normal. Reservas parciais não recebem pagamentos.

Em reservas precificadas, a idade exata de um acompanhante pode ficar pendente
quando sua faixa de cobrança já estiver confirmada; nesse caso, a reserva grava
a regra selecionada e exige a idade antes de iniciar o check-in.

O dashboard separa receita reservada (preço de reservas não canceladas por data
de check-in) de recebimentos (lançamentos por data de criação, incluindo
reversões). Ocupação é calculada em quarto-noites civis; check-ins e check-outs
excluem canceladas, e pendências vencidas ficam fora das reservas ativas e são
exibidas separadamente. O papel `receptionist` é a recepção (até 2026-09 se
chamava `manager`, o que confundia com gerente; o gerente é `admin`): pode consultar
e registrar finanças operacionais de uma reserva, mas não acessa os agregados
financeiros gerenciais, disponíveis somente ao `admin`. A sessão expõe ao
frontend `id`, `email`, `role`, `name` e `mustChangePassword` pelo endpoint
autenticado `/api/User/me`.

## Perfis

São três perfis fixos, sem permissão ajustada por pessoa:

| Perfil | Valor | Quem é | O que vê |
|---|---|---|---|
| Administrador | `platform_admin` | Dono ou sócio | Tudo do Gerente, mais a tela Usuários (cadastro e histórico) |
| Gerente | `admin` | Gerência do hotel | Gestão, tarifas, estornos, desativados, regras e configuração do WhatsApp |
| Recepção | `receptionist` | Balcão | Hoje, agenda, hóspedes, quartos e WhatsApp |

- O Administrador passa em toda checagem do Gerente (`requireRole` e `canManage`).
  As rotas só dele usam `requireRole("platform_admin")`.
- `manager` não é perfil. Era o nome antigo da recepção.
- Só o Administrador cria usuários, troca nome e perfil, desativa, reativa e
  redefine senha. Usuário não é apagado.
- A senha definida pelo Administrador é provisória: até a pessoa trocar, o
  portal só abre a tela Trocar senha.
- O portal nunca fica sem Administrador ativo, e ninguém desativa a si mesmo.
- O usuário de `BOOTSTRAP_ADMIN_EMAIL` vira Administrador quando não existe nenhum.

## Histórico de acessos

Só o Administrador consulta, na aba Histórico de `/usuarios`. Ficam registrados:
- login certo e errado, com IP e navegador;
- criação, alteração, desativação, reativação e senha de usuários;
- estorno de pagamento;
- mudança de diária da categoria, de regra de preço por hóspede e de plano tarifário,
  com o valor de antes e o de depois.

Reservas comuns e mensagens do WhatsApp não entram: reservas já têm
`reservation_events`. Senha, hash, token e cookie nunca entram.

## Financeiro da temporada

Tela `/financeiro`, só do Administrador. O hotel abre cerca de 90 dias por ano, então
o Financeiro olha uma **temporada** por vez.

- **Temporada:** nome, início e fim, cadastrados pelo Administrador. O fim é exclusivo,
  como nas tarifas: "Verão 2026/27, de 01/12 a 01/03" vale para check-ins até 28/02.
  Duas temporadas não se sobrepõem. A tela abre na temporada que contém hoje; fora
  dela, na mais recente que já começou; e, antes de todas, na próxima.
- **Recebido das reservas:** tudo o que foi pago nas reservas com check-in na
  temporada, estornos descontados, em qualquer data. O sinal pago em outubro para
  janeiro conta no verão, e a reserva cancelada conta o que ficou pago. É diferente da
  receita da Gestão, que conta pelas noites.
- **A receber:** o saldo das reservas não canceladas da temporada, nunca negativo por
  reserva.
- **Despesa:** fornecedor, categoria, descrição, data da nota, total, vencimento,
  "pago em" e temporada. Ela entra na temporada escolhida ao lançar, então a compra
  de estoque feita antes de abrir conta para a temporada.
  - Categorias fixas: Alimentos e bebidas, Limpeza e lavanderia, Manutenção, Pessoal,
    Energia/água/gás, Impostos e taxas e Outros.
  - Situação: **a pagar** (sem pagamento, vence hoje ou depois), **vencida** (sem
    pagamento, venceu), **paga** (tem "pago em") e **anulada**.
  - Nada é apagado. Corrigir é editar. Desistir é anular com motivo: a anulada sai das
    somas, fica listada e não pode mais ser editada.
- **Saldo:** recebido menos despesas pagas.
- Temporadas e despesas entram no Histórico de `/usuarios` com o antes e o depois.
- Foto da nota e leitura pela IA ficam para a `add-expense-capture`, que vai preencher
  o mesmo formulário.

## Agentes

O navegador chama somente o gateway autenticado do backend. O FastAPI exige
credencial interna, chama o backend com `BACKEND_BEARER_TOKEN` e recebe contexto
assinado do usuário iniciador. A allowlist técnica cobre somente leitura de
quartos/reservas, cotação, criação, edição e cancelamento lógico.

Mutações do agente são propostas com hash e validade de dez minutos. O backend
só é chamado após `confirmo` (ou confirmação afirmativa equivalente) vinculada
à proposta; alteração de dados, preço, disponibilidade ou expiração invalida a
proposta. Chaves estáveis tornam criação, edição, cancelamento, pagamentos e
retentativas idempotentes.

## Inicialização sem dados de demonstração

A inicialização cria o schema e os acessos configurados por ambiente, sem
cadastrar categorias, quartos, hóspedes, reservas ou regras de preço de exemplo.
`npm run seed` é mantido como comando de inicialização compatível e não apaga
nem sobrescreve dados operacionais. Tarifas e faixas etárias são cadastradas ou
importadas explicitamente. As regras antigas de R$45/R$60/R$95 não devem voltar
ao catálogo; a tabela comercial confirmada usa 0–2 grátis, 3–5 R$100 por estadia,
6–11 R$120 por diária e 12+ R$200 por diária adicional.

O teste `npm run test:integration:startup` exige um banco vazio e descartável
com nome iniciado por `portal_hotel_test_no_demo_`; ele verifica tanto a
inicialização quanto a preservação de dados ao executar o comando de seed.

## Referências

- Regras temporais e preço: `backend/src/utils/reservation.ts`
- Máquina de estados: `backend/src/utils/reservation-lifecycle.ts`
- Rotas e transações: `backend/src/modules/reservations/reservations.routes.ts`
- Schema e validações: `backend/src/modules/reservations/reservations.schema.ts`
- Diagnóstico somente leitura: `backend/src/db/reservation-diagnostics.ts`


## Assistente da recepção (2026-12-14)

O balão "Assistente IA" responde, só consultando: quartos livres numa noite ou período (mesma regra da Nova reserva: Pendente, Confirmada e Hospedada ocupam; manutenção não aparece; sem colchão extra), movimento do dia (entradas, saídas, hospedados; hoje também quartos a limpar e em manutenção) e reservas pelo nome do titular (datas, quarto, status, saldo a pagar, observações). "Para o dia 5" é uma noite (entrada dia 5, saída dia 6). Não informa preço nem grava nada: o botão "Nova reserva" do cartão abre o modal com quarto e datas, e a recepção confere e salva. Change `add-reception-assistant-agent`.
