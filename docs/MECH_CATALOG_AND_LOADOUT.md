# Catálogo de mechs e estado atual da montagem

## Extração realizada

O catálogo estático que ficava dentro do grande bloco `runGame()` foi movido para:

- `src/catalog/catalog.js`

O arquivo é carregado como script clássico antes de `runGame()`, disponibilizando `window.MWCatalog`. O código do jogo continua usando o nome local `CATALOG`, agora apontando para esse objeto. Isso preserva os IDs e os dados existentes sem converter o bloco principal em módulo ES.

O catálogo contém atualmente:

| Categoria | Itens |
| --- | ---: |
| Cabeças | 11 |
| Braços direitos | 3 |
| Braços esquerdos | 28 |
| Brocas | 7 |

## Dependências identificadas

- `populateCatalogSelectors()`: lê `CATALOG`, filtra desbloqueios por fase e preenche os quatro seletores do hangar.
- `buildProceduralUnit()`: consome os IDs selecionados e reconstrói o modelo 3D do jogador.
- `updateHudLabels()`: consulta os dados do braço esquerdo e da broca para atualizar a interface.
- `setStage()`: altera a fase, atualiza desbloqueios e reconstrói a unidade.
- `selectQuickClass()`: troca o tipo de unidade sem trocar o conjunto de peças selecionado.
- `togglePilotEject()`: guarda e restaura um loadout temporário quando o piloto abandona ou reentra no mech.
- Eventos dos seletores: alteram diretamente `state.headId`, `state.rightArmId`, `state.leftArmId` e `state.drillId`, e chamam `buildProceduralUnit()`.

## Limite importante: ainda não existe inventário persistente

A versão atual tem um catálogo de opções e um loadout ativo em `state`, além de `savedMechLoadout` usado na ejeção temporária do piloto. Não foi encontrado um inventário de peças independentes, slots de sete mechs, IDs individuais de peças, raridade, pintura ou salvamento/carregamento de coleções.

Portanto, a extração do catálogo não implementa esses sistemas nem altera as regras de compatibilidade. Eles precisam ser construídos como uma etapa própria, com validação centralizada antes de ligar a interface de montagem.

## Próxima etapa segura

Criar um módulo de domínio de loadouts/inventário com funções puras e testes, antes de conectar qualquer alteração visual ao modelo 3D. A regra de compatibilidade deve ficar centralizada: corpo, cabeça e braço direito gerais; braço esquerdo proibido no mech aéreo; broca exclusiva do mech aéreo. A camada visual só aplicará um loadout depois que a validação for aprovada.
