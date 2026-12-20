## ADDED Requirements

### Requirement: Trocar o quarto pela edição da reserva
A edição da reserva SHALL ter o campo Quarto em toda reserva que pode ser editada, com o quarto atual marcado e os quartos ativos para escolher. Antes de salvar, a cotação SHALL mostrar o novo valor ou avisar que o quarto não está disponível no período. O sistema SHALL recusar a troca quando o quarto estiver ocupado no período, em manutenção ou desativado. Valor manual SHALL ser mantido na troca; valor de tabela SHALL ser recalculado pelo novo quarto.

#### Scenario: Trocar o quarto de uma reserva hospedada
- **WHEN** a recepção edita uma reserva hospedada, escolhe um quarto livre no período e salva
- **THEN** a reserva passa para o novo quarto e o antigo fica livre nessas datas

#### Scenario: Quarto ocupado
- **WHEN** a recepção escolhe um quarto que já tem reserva no período
- **THEN** a edição avisa que o quarto não está disponível e não salva

#### Scenario: Valor manual na troca
- **WHEN** a reserva tem valor manual e a recepção troca o quarto
- **THEN** o total continua o mesmo

### Requirement: Edição de reserva concluída com motivo
Todos os perfis autenticados SHALL poder editar uma reserva `Concluída` com as mesmas regras de uma `EmAndamento`: quarto, datas, acompanhantes e valor. O sistema SHALL exigir o motivo da alteração e SHALL gravá-lo no histórico da reserva, com o estado anterior e o novo. A reserva SHALL continuar `Concluída`, e a edição SHALL NOT enviar extrato nem ficha. A reserva `Cancelada` SHALL continuar sem edição (409).

#### Scenario: Trocar o quarto de uma reserva concluída
- **WHEN** a recepção troca o quarto de uma reserva concluída e informa o motivo
- **THEN** a troca é salva, a reserva continua concluída e o motivo aparece no histórico

#### Scenario: Concluída sem motivo
- **WHEN** alguém salva uma reserva concluída sem o motivo
- **THEN** a resposta é 400 e nada muda

#### Scenario: Valor manual numa concluída
- **WHEN** a recepção muda o valor de uma reserva concluída, com o motivo do ajuste e o motivo da alteração
- **THEN** o total e o saldo são recalculados e nenhum extrato é enviado

#### Scenario: Arrastar uma reserva concluída na Agenda
- **WHEN** a recepção arrasta uma reserva concluída para outro quarto no mapa
- **THEN** a confirmação pede o motivo antes de trocar

#### Scenario: Reserva cancelada
- **WHEN** alguém tenta editar uma reserva cancelada
- **THEN** a resposta continua 409
