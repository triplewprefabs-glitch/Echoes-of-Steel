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

## Núcleo de domínio já criado

O primeiro módulo independente está em `src/loadout/loadouts.js` e é disponibilizado como `window.MWLoadouts`. Ele não depende de Babylon.js nem do DOM e ainda não altera o loadout ativo do jogo.

Funções implementadas:

- Criar instâncias de peças com `instanceId`, slot, definição, modelo, raridade, atributos e pintura.
- Criar inventário, adicionar peças sem duplicar IDs e remover uma instância específica, respeitando bloqueios de modificação.
- Verificar centralmente se uma peça pode entrar em uma aposta com `canBetPart()`; peças protegidas são recusadas.
- Validar loadouts completos.
- Validar compatibilidade de slots antes de equipar.
- Aplicar várias peças em uma operação atômica ao trocar o chassi, evitando estados intermediários inválidos.
- Criar os sete espaços de mech, exigindo um primeiro loadout válido em vez de inventar peças iniciais.

Regras centralizadas:

- Cabeça e braço direito são aceitos em todos os chassis.
- Braço esquerdo é proibido no mech aéreo.
- Broca é exclusiva do mech aéreo.
- Mech aéreo exige broca e não pode ter braço esquerdo.
- Outros chassis exigem braço esquerdo e não podem ter broca.


## Ponte inicial com o hangar legado

Foi acrescentado `src/loadout/hangar-adapter.js`, carregado antes de `runGame()`. Ele mantém uma representação de peças individuais por instância e converte as escolhas do hangar para o núcleo `MWLoadouts`.

- O loadout inicial atual do protótipo é convertido em instâncias separadas de corpo, cabeça, braço direito e braço esquerdo.
- Ao escolher outra peça nos seletores, uma nova instância é adicionada ao inventário em memória; a peça anterior não é apagada.
- A raridade provisória dessas instâncias é **Comum**. Isso não representa ainda a distribuição definitiva de raridades nem recompensas de campanha.
- Trocas entre chassi aéreo e terrestre são aplicadas atomicamente: o aéreo recebe broca e remove braço esquerdo; os demais recebem braço esquerdo e removem broca.
- A última escolha de braço esquerdo e de broca é preservada ao alternar entre chassis.
- Os seletores continuam sendo os controles existentes. A reconstrução 3D só acontece depois da validação do loadout.
- O loadout do mech permanece separado do modo Piloto, para que a sincronização das peças não force o jogador a sair do piloto.

**Limites desta etapa:** o inventário local é salvo em `localStorage` com versão de esquema e validação ao restaurar. Ainda não há banco online, transferência de apostas ou sincronização entre dispositivos. Os seletores legados ainda mostram opções do catálogo conforme a fase; esta ponte técnica não transforma todo o catálogo em recompensas desbloqueadas.


## Garagem de sete mechs e Modo Treino

O módulo `src/loadout/garage.js` cria a estrutura inicial da garagem sem depender da renderização. Ele:

- Gera um chassi inicial aleatório entre bípede, aranha, tanque e aéreo.
- Escolhe cabeça e braço direito aleatórios do catálogo.
- Para chassis terrestres, escolhe um braço esquerdo; para o aéreo, escolhe uma broca e não cria braço esquerdo.
- Registra as peças iniciais como instâncias independentes de raridade **Comum**.
- Marca todas as peças originais do mech inicial com `protectedFromBet` e `protectedFromModification`.
- O slot 1 (índice interno 0) fica bloqueado: não pode ser editado, e nenhuma peça original dele pode ser removida ou usada em apostas.
- Reserva sete posições: a primeira contém o mech inicial e as outras seis começam vazias.
- Devolve snapshots clonados para impedir que chamadas externas alterem acidentalmente os dados internos.

A aleatoriedade pode ser injetada para que os testes sejam reproduzíveis.

A interface do hangar em `src/loadout/garage-ui.js` mostra os sete espaços, permite criar mechs nos slots 2–7 e ativar um deles no cenário 3D. O inventário visual lista as instâncias de peças, raridade, estado instalado/disponível e slot de instalação. Peças livres compatíveis podem ser equipadas em um mech adicional; o modelo 3D e os seletores são atualizados após a validação. O chassi é alterado pelos controles de classe porque sua troca exige também uma peça dependente compatível. O slot 1 permanece bloqueado e suas peças não podem ser editadas, equipadas em outros mechs ou apostadas.

O protótipo continua abrindo diretamente no **Modo Treino**. A pista, os seletores de classe, o hangar, o avanço manual de fase, o spawn de alvos e os controles de diagnóstico permanecem disponíveis para testar mudanças sem depender de campanha ou multiplayer. O modo treino não será removido quando a campanha for adicionada.

## Testes e limite atual

Os testes unitários ficam em `tests/domain/` e cobrem compatibilidade, identidade de peças, inventário, remoção, duplicação de IDs, troca atômica de chassis, geração do mech inicial e reserva dos sete espaços. Os testes de navegador também verificam que o Modo Treino permanece disponível.

A seleção dos slots adicionais, a reconstrução do mech 3D e a interface visual do inventário já estão conectadas. A garagem e suas recompensas já possuem persistência local, backup e raridades configuradas; ainda não há sincronização online nem backend autoritativo de apostas. A proteção do slot inicial existe no domínio local; a validação autoritativa de transferências deverá ser implementada no servidor quando o multiplayer existir.


## Inventário visual e montagem por instância

O painel `INVENTÁRIO DE PEÇAS` apresenta cada instância com seu tipo, nome, raridade e situação:
- Peças do mech inicial aparecem marcadas como protegidas e nunca recebem ação de equipar.
- Peças instaladas identificam em qual slot de mech estão sendo usadas.
- Peças livres podem ser equipadas no mech adicional ativo se forem compatíveis e não estiverem instaladas em outro mech.
- Após equipar, o loadout, os seletores do hangar e o modelo 3D são sincronizados; instâncias inalteradas são preservadas.
- O corpo/chassi aparece no inventário para identificação, mas sua troca é feita pelo seletor de classe, pois precisa ocorrer junto com braço esquerdo ou broca compatível.

O inventário e os sete slots agora persistem entre sessões no navegador. Ainda não há peças recebidas de campanha/apostas nem sincronização online. Os seletores antigos do Modo Treino ainda podem criar instâncias a partir das opções liberadas do catálogo; a montagem definitiva baseada exclusivamente em propriedade será consolidada quando esses controles legados forem substituídos.


## Miniaturas e persistência local

O inventário agora apresenta miniaturas simbólicas por categoria de peça (corpo, cabeça, braços e broca), com cores e glifos distintos. Elas são indicadores visuais de categoria, não renders fiéis dos modelos 3D. Quando os assets reais de cada peça forem fornecidos/organizados, essas miniaturas poderão ser substituídas por imagens correspondentes sem alterar o sistema de inventário.

O módulo `src/loadout/storage.js` grava o snapshot da garagem em `localStorage` sob a chave `metal-warriors.garage`, com versão de esquema. São persistidos:
- os sete slots e o slot ativo;
- os IDs únicos das instâncias;
- modelos, raridade, atributos e pintura de cada peça;
- flags de proteção do mech inicial.

Na inicialização, `src/loadout/garage.js` valida a estrutura, os loadouts, a correspondência entre peças e slots, a unicidade das instâncias e a proteção do slot inicial antes de aceitar o snapshot. Dados corrompidos ou incompatíveis não são aplicados parcialmente; o jogo inicia uma garagem nova para manter o Modo Treino acessível.

A persistência é local ao navegador/dispositivo e não substitui armazenamento de servidor. Limpar os dados do site ou trocar de navegador/dispositivo remove o acesso a essa cópia local. A transferência de apostas online continuará dependendo de backend autoritativo.


## Backup portátil da garagem

A seção de garagem do Hangar oferece **Exportar backup** e **Importar backup**:
- Exportar gera `metal-warriors-garage-backup.json` com slots, inventário e slot ativo.
- Importar aceita somente o formato/versionamento reconhecido e primeiro constrói uma garagem temporária.
- A garagem atual só é substituída depois que o módulo de domínio valida slots, loadouts, catálogo, IDs e proteção do mech inicial.
- Arquivos inválidos ou incompatíveis são recusados sem apagar a garagem que já está carregada.
- Depois da importação, o estado passa a ser salvo também no armazenamento local do navegador.

O arquivo JSON é uma cópia portátil dos dados locais, não uma sincronização online. Não use backups de origem desconhecida como fonte confiável; a validação estrutural e de compatibilidade é aplicada antes de aceitar os dados.


## Recompensas de peças escondidas da campanha

O módulo `src/campaign/rewards.js` fornece a primeira camada de recompensas:
- Gera uma peça por coleta, escolhida entre corpo, cabeça, braço direito, braço esquerdo ou broca.
- A definição sempre vem do catálogo oficial; não aceita IDs de peças inventadas.
- Aplica uma das cinco raridades: Comum, Incomum, Rara, Épica ou Lendária. Pesos iniciais configurados: 60%, 25%, 10%, 4% e 1%.
- O sorteio é independente do chassi ativo: pode gerar braço esquerdo para quem está usando um mech aéreo ou broca para quem está usando um mech terrestre. Peças incompatíveis permanecem no inventário para uso futuro em outro slot de mech.
- A peça entra no inventário como instância independente, com ID próprio e flags de aposta/modificação desprotegidas. Isso não libera as peças do mech inicial.
- O snapshot da garagem registra os IDs dos mapas já coletados em `campaignRewards.claimedMapIds`; a informação acompanha o armazenamento local e o backup JSON.

A integração disponível é `window.MWCollectHiddenCampaignReward(mapId, context)`. O futuro coletável escondido do mapa deve chamar essa função somente quando o jogador realmente concluir a coleta. O identificador do mapa deve ser estável e único, por exemplo `campaign-world-01-stage-03`. Uma segunda chamada para o mesmo mapa é recusada. O parâmetro `context` não filtra os slots: a recompensa não é ajustada ao mech ativo e nunca é equipada automaticamente.

**Limite atual:** ainda não há campanha jogável nem mapas com coletáveis posicionados. O gerador, a entrada no inventário, a prevenção de coleta duplicada e a persistência estão preparados; a ligação com colisão/interação do objeto escondido será feita quando o fluxo de fases e os mapas da campanha forem implementados. O Modo Treino permanece independente.


## Progressão da campanha (base técnica)

O módulo `src/campaign/progression.js` adiciona uma máquina de estados independente para a campanha single-player:
- Recebe uma lista configurável de IDs de fases; a quantidade e os mapas reais serão definidos quando as imagens/etapas forem fornecidas.
- A primeira fase começa como `available`; as seguintes ficam `locked`.
- Só permite concluir a fase atualmente disponível. Ao concluir, desbloqueia a próxima em ordem.
- Persiste o progresso em `localStorage` na chave `metal-warriors.campaign`, validando versão, lista de fases e sequência concluída ao restaurar.
- Dispara `mw:campaign-start` no primeiro início e `mw:campaign-complete` ao concluir a última fase, eventos já reconhecidos pelo controlador de cinematics.
- A interface de integração é `window.MWConfigureCampaignProgression(stageIds)`, `window.MWStartCampaign()` e `window.MWCompleteCampaignStage(stageId)`.

**Limite atual:** isto é a base de progressão, não uma campanha jogável ainda. A lista de fases não é preenchida porque os mapas e a quantidade total dependem das imagens que serão enviadas. Também faltam fluxo de objetivos, carregamento dos mapas e pontos reais de coleta. O Modo Treino continua sendo a entrada padrão e não depende dessa progressão.
