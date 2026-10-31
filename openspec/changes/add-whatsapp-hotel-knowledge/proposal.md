## Why

A recepção repete respostas e a IA não dispõe de uma Base do hotel editável e confiável. O redesign já prevê respostas prontas com `/`; esta entrega transforma essa referência visual em contratos e tarefas implementáveis.

## What Changes

- Nova aba Base do hotel: fatos publicados pelo gerente e modelos de resposta, com estados de carregamento, erro, vazio e permissão.
- Respostas rápidas pesquisáveis por `/` no campo de resposta, com seleção por teclado, prévia e revisão humana antes de enviar.
- Variáveis resolvidas pelo backend a partir do contato, de uma reserva selecionada explicitamente e dos fatos publicados. Dados ausentes ficam destacados e impedem o envio até serem completados.
- Fatos autorizados entram no contexto das sugestões da IA; fatos internos não entram nem são divulgados ao hóspede.
- Entrega incremental: primeiro modelos e `/`; depois fatos e integração com sugestões. Mensagens de rotina ficam numa change posterior, com regras próprias de elegibilidade, deduplicação e consentimento.

## Capabilities

### New Capabilities

- `whatsapp-quick-replies`: gestão de modelos, expansão segura de variáveis e uso de `/` com revisão humana.
- `whatsapp-hotel-knowledge`: fatos publicados, acesso por papel e fornecimento de contexto seguro à IA.

### Modified Capabilities

Nenhuma spec principal será alterada nesta proposta. As changes de inbox e redesign ainda não arquivadas continuam sendo dependências; os requisitos novos são aditivos.

## Impact

- Frontend: `ReplyComposer`, `WhatsappWorkspace`, navegação do WhatsApp e nova página Base do hotel.
- Backend: módulo WhatsApp, rotas autenticadas, persistência de fatos/modelos, expansão e contexto das sugestões.
- Agents: contrato das sugestões e prompt para distinguir instruções de conteúdo cadastrado.
- Schema novo, sem execução de DDL nesta organização. Sem provedor novo ou aumento de chamadas à IA para usar modelos.
- Referências: `redesign-portal-interface/proposal.md`, `Whatsapp.dc.html` e `WhatsappBase.dc.html` em `.design/marazul-dashboard/project/`.

## Non-goals

Transcrição, leitura de comprovantes, notas internas, manutenção, agendamento/envio automático, mudanças na pontuação da fila e baixa de pagamentos. Não copiar valores fictícios, políticas ou chaves Pix dos protótipos para a base real.
