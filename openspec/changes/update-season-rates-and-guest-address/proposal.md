# Tarifas da temporada 2026/2027 e endereço do hóspede

## Why

O hotel trouxe a folha "Valores temporada 2026/2027" (foto do caderno, 07/12/2026). Hoje a produção cobra o tempo todo os valores de Natal e Ano Novo, o solteiro paga a meia pensão de casal e o adicional por idade é igual no café e na meia pensão. A recepção também precisa anotar endereço e cidade do hóspede.

## What Changes

- **Preço padrão da temporada** (casal, café/meia pensão): Super Luxo 480/580, Luxo 450/550, Standard 430/530, Simples 400/500.
- **Solteiro com meia pensão**: campo novo na categoria. Simples 240/300 e Standard 258/318 (café/meia pensão). Luxo e Super Luxo seguem sem preço de solteiro: o solteiro paga o de casal.
- **Tarifa especial "Natal e Ano Novo"**: diária sem período, escolhida pela recepção na reserva quando for o caso (decisão de 07/12/2026: a recepção cuida das datas). Só o pacote fechado mantém entrada e saída fixas. Casal: Super Luxo 528/638, Luxo 495/605, Standard 473/583, Simples 440/550. Solteiro: os mesmos valores do preço padrão.
- **Adicional por regime de alimentação**: cada faixa de idade tem valor com café e com meia pensão, sempre por diária. 0–2 grátis; 3–5 30/50; 6–11 80/100; 12+ 120/150.
- **Endereço e profissão do hóspede**: Endereço (texto livre), Cidade e UF, opcionais, na ficha do hóspede e na nova reserva; Profissão, opcional, na ficha do hóspede.

## Capabilities

### New Capabilities

- `season-rates`: preço de solteiro por regime e adicional por idade por regime.
- `guest-address`: endereço, cidade e UF no cadastro do hóspede.

## Impact

Banco (colunas aditivas em `categories`, `pricing_rules`, `clients`), cálculo central `calculateReservationPricing`, rotas de categorias, regras de idade, clientes e reservas, tela Tarifas, nova reserva e ficha do hóspede, fatos do WhatsApp. Valores comerciais aplicados por script em transação, depois da publicação.

- **Tarifas especiais sem período**: a diária especial deixa de ter "válida a partir de" e "última saída"; o pacote continua com datas. A IA do WhatsApp deixa de cotar diárias especiais, porque não há como saber quando valem.
- **Nova reserva**: a diária ao lado dos quartos segue a tarifa, a alimentação e a ocupação escolhidas; pacote fora das datas aparece bloqueado; a lista de hóspedes mostra o valor reservado.

## Non-goals

- Dividir uma hospedagem entre preço padrão e Natal/Ano Novo.
- CEP com busca automática.
- Preço de solteiro no Luxo e no Super Luxo.
- Mudar reservas existentes (a produção não tem reservas desde a limpeza de 07/12/2026).
