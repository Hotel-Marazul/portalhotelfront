## ADDED Requirements

### Requirement: CPF completo para todos os perfis
O portal SHALL mostrar o CPF completo do hóspede para Recepção, Gerente e Administrador na ficha do hóspede, na tela e na lista de Hóspedes, no resumo da reserva, nos acompanhantes e no painel do hóspede no WhatsApp. As rotas SHALL devolver o CPF gravado, sem máscara, para todos os perfis autenticados.

O assistente de IA SHALL NOT receber CPF. O CPF SHALL NOT aparecer em log nem no Histórico do Administrador.

#### Scenario: Recepção abre a ficha do hóspede
- **WHEN** a recepção abre a ficha de um hóspede com CPF 123.456.789-09
- **THEN** a ficha mostra 123.456.789-09

#### Scenario: Recepção abre a reserva
- **WHEN** a recepção abre uma reserva cujo titular e acompanhante têm CPF
- **THEN** a reserva mostra os dois CPFs completos

### Requirement: Busca por parte do CPF
Todos os perfis autenticados SHALL achar o hóspede digitando parte do CPF.

#### Scenario: Recepção busca pelo começo do CPF
- **WHEN** a recepção busca "123456" na lista de hóspedes
- **THEN** o hóspede com CPF 123.456.789-09 aparece
