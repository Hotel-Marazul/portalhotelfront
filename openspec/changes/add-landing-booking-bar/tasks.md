## 1. Mensagem

- [ ] 1.1 Criar a montagem do pedido (`booking-request.ts`): validação das datas e das idades, noites, plural de adulto/criança/noite/ano, aviso acima de 4 pessoas e o link `wa.me`; cobrir os cenários da spec em `tests/landing-booking-request.test.mjs`.

## 2. Barra na landing

- [ ] 2.1 Criar a barra na abertura: calendário de intervalo (react-day-picker em popover Radix, dias passados bloqueados), contadores de adultos e crianças, idade por criança, erros junto ao campo e envio abrindo o WhatsApp; verificar a 390px e 1440px e só com teclado.
- [ ] 2.2 Fazer o "Consultar o …" de cada acomodação levar as datas e os hóspedes válidos da barra; manter a mensagem atual quando a barra está vazia; cobrir no teste.
