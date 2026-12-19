## ADDED Requirements

### Requirement: Ficha de entrada
O sistema SHALL montar a ficha de entrada de uma reserva com:
- o nome do hotel;
- o titular com nome, CPF completo, telefone, e-mail, endereço, profissão e veículo;
- os acompanhantes com nome e idade, e o vínculo dos menores;
- o quarto, a categoria, a entrada, a saída e as noites;
- o total das diárias e o total pago;
- as regras do hotel;
- a autorização de uso dos dados;
- o estado da assinatura.

Todos os perfis autenticados SHALL poder baixar a ficha em PDF na reserva `Confirmada` no dia da entrada, `EmAndamento` ou `Concluída`. Em outro caso, a resposta SHALL ser 409.

A ficha assinada SHALL ser desenhada a partir do retrato gravado na assinatura, com as regras e o pago daquele momento. A ficha SHALL NOT trazer CPF ou documento dos acompanhantes.

#### Scenario: Baixar a ficha assinada depois de mudar as regras
- **WHEN** o titular assinou a ficha com a regra "não aceitamos animais de estimação" e o gerente depois apaga essa regra
- **THEN** o PDF da ficha assinada continua mostrando "não aceitamos animais de estimação"

#### Scenario: Ficha antes do dia da entrada
- **WHEN** a recepção pede o PDF da ficha de uma reserva confirmada para amanhã
- **THEN** a resposta é 409

### Requirement: Pedido de assinatura da ficha
Todos os perfis autenticados SHALL poder pedir a assinatura da ficha numa reserva `Confirmada`, no dia da entrada, com os dados do check-in completos. Dados completos são: detalhes da reserva preenchidos, CEP ou país do titular e documentos dos acompanhantes.

O pedido SHALL gerar um link de uso único válido por 24 horas, revogar o pedido pendente anterior, guardar as regras do momento, mandar o link pelo WhatsApp do hotel quando possível e entrar no histórico da reserva. Fora dessas condições, a resposta SHALL ser 409 com o motivo.

#### Scenario: Pedido com dados incompletos
- **WHEN** a recepção pede a assinatura de uma reserva cujo titular está sem CEP
- **THEN** a resposta é 409 com a mesma mensagem do check-in

#### Scenario: Pedido antes do dia
- **WHEN** a recepção pede a assinatura de uma reserva confirmada para amanhã
- **THEN** a resposta é 409

### Requirement: Assinatura da ficha pelo celular do titular
Quem tiver um link válido SHALL poder, sem login, ver a ficha e assinar com o dedo. A assinatura SHALL guardar data e hora, IP, aparelho, o retrato da ficha e o hash do retrato, e SHALL entrar no histórico da reserva.

O link SHALL deixar de valer:
- depois de usado;
- depois de 24 horas;
- quando a reserva sair de `Confirmada`;
- quando um dado da ficha mudar;
- quando outro pedido for feito.

Todos esses casos SHALL responder com a mesma mensagem de link inválido e nenhum dado.

#### Scenario: Titular assina
- **WHEN** o titular abre um link válido, assina e confirma
- **THEN** a recepção vê a ficha como assinada

#### Scenario: Recepção corrige o CPF depois da assinatura
- **WHEN** a recepção corrige o CPF do titular depois de a ficha estar assinada
- **THEN** a ficha volta a pedir assinatura e o check-in sem ela responde 409

#### Scenario: Pagamento depois da assinatura
- **WHEN** a recepção registra um pagamento depois de a ficha estar assinada
- **THEN** a ficha continua assinada

### Requirement: Ficha exigida no check-in
O check-in (`EmAndamento`) SHALL exigir a ficha assinada que bate com os dados de agora ou a marcação de que o titular não assinou, com motivo de 3 a 300 caracteres. Sem nenhuma das duas, a resposta SHALL ser 409 com o código `CHECK_IN_FORM_REQUIRED` e a reserva SHALL continuar confirmada.

A marcação SHALL entrar no histórico da reserva e no PDF ("Não assinado: motivo"). A divisão de estadia SHALL NOT passar por essa exigência.

#### Scenario: Check-in sem ficha
- **WHEN** a recepção faz o check-in de uma reserva sem ficha
- **THEN** a resposta é 409 `CHECK_IN_FORM_REQUIRED`

#### Scenario: Titular não quis assinar
- **WHEN** a recepção faz o check-in com o motivo "hóspede preferiu não assinar"
- **THEN** a reserva fica hospedada e o PDF mostra "Não assinado: hóspede preferiu não assinar"

#### Scenario: Check-in com a ficha assinada
- **WHEN** a recepção faz o check-in de uma reserva com a ficha assinada
- **THEN** a reserva fica hospedada e o link pendente deixa de valer

### Requirement: Regras do hotel
Gerente e Administrador SHALL poder editar as regras do hotel, de 1 a 30, cada uma com 3 a 300 caracteres. A mudança SHALL entrar no Histórico do Administrador com as regras antes e depois. A recepção SHALL poder ler as regras e SHALL NOT poder editar. O sistema SHALL começar com as regras:
- "Check-in a partir das 14h e check-out até as 12h.";
- "Entrada pela manhã quando o quarto já estiver liberado.";
- "Não aceitamos animais de estimação.".

#### Scenario: Recepção tenta editar
- **WHEN** a recepção envia novas regras
- **THEN** a resposta é 403

#### Scenario: Gerente muda uma regra
- **WHEN** o gerente troca o texto de uma regra
- **THEN** os novos pedidos de assinatura mostram o texto novo e o Histórico do Administrador registra a mudança

### Requirement: Ficha assinada pelo WhatsApp
Quando o titular confirmar a assinatura, o sistema SHALL mandar a ficha assinada em PDF pelo WhatsApp do hotel ao telefone do cadastro, como mensagem automática. Falha, WhatsApp desligado ou cliente sem telefone SHALL NOT desfazer a assinatura, e o histórico SHALL registrar o envio ou a falha.

Todos os perfis autenticados SHALL poder reenviar a ficha e o link pendente pelo WhatsApp. O reenvio do link SHALL aceitar só o link do pedido pendente da própria reserva.

#### Scenario: Titular assina com o WhatsApp ligado
- **WHEN** o titular assina a ficha e o cadastro tem telefone
- **THEN** o PDF da ficha assinada sai pelo WhatsApp como mensagem automática

#### Scenario: Reenvio de link de outra reserva
- **WHEN** a recepção tenta reenviar, pela reserva A, o link de assinatura da reserva B
- **THEN** a resposta é 409 e nada é enviado
