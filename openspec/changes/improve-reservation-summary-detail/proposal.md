# Resumo da reserva com estadia dividida e diárias detalhadas

## Why

Na aba Resumo, uma estadia dividida aparece como uma lista solta de "4 reservas no mesmo nome": não diz qual reserva saiu de qual, quantas pessoas ficaram em cada quarto nem de onde vem cada valor. O preço mostra "2 diárias · casal × R$ 450,00" e só a soma dos adicionais, sem cada hóspede nem as datas. A recepção não consegue explicar a conta ao hóspede. Pedido de 15/12/2026, com o desenho aprovado no mesmo dia (caso real: quarto 123 dividido em 27/12 entre o 123 e o 131).

## What Changes

- **Quadro da estadia** (reservas do mesmo grupo):
  - título com o cliente, o período inteiro e a quantidade de quartos;
  - cada reserva com datas, diárias, pessoas e a composição do valor (diária casal/solteiro + adicionais; consumos quando houver);
  - as partes de uma divisão ficam recuadas abaixo da reserva de onde saíram, com a frase "Em 27/12 a estadia foi dividida: 2 pessoas ficam no 123 e 2 vão para o 131";
  - a reserva aberta é destacada com "Esta reserva";
  - total, pago e saldo da estadia em linhas separadas.
- **Preço desta reserva**: diária base, cada adicional com idade e regra, valor por diária, uma linha por data com o dia da semana (estadias longas viram intervalo + "× N diárias"; pacote não lista datas), taxas por hospedagem, desconto e total.
- Backend: o detalhe da reserva devolve os adicionais por hóspede (mesma conta da cotação; vazio quando não bate com o total gravado) e cada item do grupo devolve tipo do quarto, diárias, pessoas, diária, adicionais, consumos e de qual reserva saiu; o grupo devolve o total pago.

## Capabilities

### New Capabilities

- `reservation-summary-detail`: leitura da estadia e do preço no Resumo da reserva.

## Impact

Rota de detalhe da reserva (só leitura, campos novos) e aba Resumo da reserva. Nenhuma regra de preço, gravação ou permissão muda.

## Non-goals

- Diária diferente por data (o preço continua igual em todas as noites da reserva).
- Juntar pagamentos do grupo.
