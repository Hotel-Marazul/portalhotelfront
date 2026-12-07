## ADDED Requirements

### Requirement: Endereço no cadastro do hóspede

O cadastro do hóspede SHALL ter Endereço (texto livre), Cidade e UF, todos opcionais, na ficha do hóspede e no formulário de nova reserva. A UF MUST ser vazia ou uma sigla de duas letras. Alterações MUST entrar no histórico de auditoria do hóspede.

#### Scenario: Hóspede com endereço
- **WHEN** a recepção salva um hóspede com endereço "Rua das Flores, 10", cidade "Curitiba" e UF "PR"
- **THEN** os três aparecem ao abrir a ficha de novo

#### Scenario: Hóspede sem endereço
- **WHEN** a recepção salva um hóspede sem endereço, cidade e UF
- **THEN** o cadastro é aceito

#### Scenario: UF inválida
- **WHEN** a recepção envia UF "Paraná"
- **THEN** o backend responde 400 explicando que a UF tem duas letras
