## Implementação
- [x] 1. Solteiro com meia pensão: coluna, cálculo central, API de categorias, tela Tarifas, cotação e WhatsApp, com teste.
- [x] 2. Adicional por regime: coluna, cálculo central, API de regras de idade, tela Tarifas, nova reserva, com teste.
- [x] 3. Endereço e profissão do hóspede: colunas, API de clientes, ficha do hóspede e nova reserva, com teste.
- [x] 4. Script `activate-season-2026-27-rates` com os valores da folha e a tarifa Natal e Ano Novo, com teste.

- [x] 4b. Diária especial sem período (pacote mantém datas), preço da tarifa ao lado dos quartos, pacote bloqueado fora das datas, valor reservado na lista de hóspedes.

## Entrega
- [x] 5. Publicar, fazer backup e rodar o script em produção; conferir os cenários pela cotação.
  - 2026-12-08: deploy do pipeline 3166944389 e backup `antes-temporada-2026-27-20261208-000345.dump`.
  - A produção não tinha `hotel_seasonal_rate_catalogs`: criada com o DDL do import de 2026-10-26 e só o registro do catálogo, para guardar o histórico.
  - Rodada a correção `marazul-connected-rooms-2026-10-28.sql`, que estava pendente: 115 sozinho; 116/117 e 125/126 conjugados.
  - Script da temporada aplicado. 9 cenários da folha conferidos pela cotação real (800, 1100, 318, 318, 240, 450, 1380, 1740, 480).
- [ ] 6. Registrar a decisão em `.mente/tecnico/`, rodar `openspec-observe` e `openspec-verify`.
