## ADDED Requirements

### Requirement: Identificação dos acompanhantes no check-in

Cada acompanhante SHALL ter nome, data de nascimento e CPF ou outro documento para o check-in ser feito. A idade MUST ser calculada pela data de nascimento na data de entrada. Com diária manual, cadastrar acompanhantes MUST NOT mudar o valor da reserva. O CPF do acompanhante MUST aparecer mascarado e MUST ser mantido quando a edição não o reenviar.

#### Scenario: Família com diária manual
- **WHEN** a reserva tem diária total manual de 900 e a recepção cadastra no check-in dois acompanhantes com nome, nascimento e documento
- **THEN** o check-in é feito e o total continua o mesmo

#### Scenario: Criança sem documento
- **WHEN** um acompanhante não tem CPF nem outro documento
- **THEN** o check-in não passa e a mensagem diz qual acompanhante e o que falta

### Requirement: Menores (ECA)

Todo acompanhante menor de 18 anos na data de entrada SHALL ter o vínculo registrado: filho(a) do titular, sob guarda ou tutela do titular, pai ou mãe entre os acompanhantes, ou autorização dos pais. Com autorização, o check-in MUST exigir "autorização conferida", e o sistema MUST gravar quem conferiu e quando.

#### Scenario: Neto com os avós
- **WHEN** uma criança de 8 anos vem com os avós e a recepção marca "autorização dos pais" sem conferir
- **THEN** o check-in não passa até a autorização ser conferida

#### Scenario: Filho do titular
- **WHEN** a criança é registrada como filha do titular
- **THEN** o check-in passa sem autorização
