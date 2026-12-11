# Arquitetura dos cenários da campanha

## Escopo confirmado

- A campanha usa fases oficiais, construídas a partir das 12 imagens recebidas, na ordem enviada.
- A jogabilidade permanece lateral 2.5D. A profundidade é usada para volume visual e construção dos cenários, não para liberar exploração 3D em todas as direções.
- O Editor de Mapas é exclusivo para mapas multiplayer. Ele não cria, edita nem substitui as fases oficiais da campanha.
- O Modo Treino permanece separado e disponível para testes.
- Novos inimigos e novas fases poderão ser adicionados depois, sem exigir que o Editor de Mapas multiplayer seja usado.

## Estrutura de uma fase

O módulo `src/campaign/scene-schema.js` define o contrato de dados inicial para uma fase de campanha:

- Identidade: versão, ID e título.
- Referência: número da imagem de referência (1–12).
- Modo: `side-2.5d`.
- Limites do mundo: largura, altura e profundidade.
- Ponto de entrada e saída.
- Geometria: plataformas, paredes, tetos, estruturas, decoração e perigos, com posição, dimensões, material, prefab opcional e colisão explícita.
- Atores: inimigos, mechs neutros, itens coletáveis, checkpoints e saída.

Cada objeto precisa de ID único. Dimensões devem ser positivas e colisões devem ser declaradas explicitamente. Decoração não pode receber colisão por engano; um objeto sólido deve ser classificado como estrutura ou perigo.

## Mechs abandonados

Um ator do tipo `neutral-mech` exige uma definição de mech e a propriedade `pilotable: true`. A validação garante que uma unidade neutra cadastrada como mech abandonado seja pilotável.

A continuidade entre fases deverá guardar o mech de campanha atualmente pilotado em estado próprio da campanha. Esse estado não substitui o inventário permanente, os sete slots da garagem nem o mech inicial protegido.

## Separação dos sistemas

- Campanha: mapas oficiais e seus eventos.
- Editor multiplayer: mapas personalizados de partidas.
- Editor de inimigos: definições reutilizáveis de adversários.
- Prefabs: objetos de cenário reutilizáveis, com suporte futuro a criação pelo jogador no contexto multiplayer.
- Modo Treino: ambiente independente de testes.

## Limite desta etapa

O schema e seus testes são a primeira fundação de dados. Ainda não há mapas oficiais modelados, renderer de campanha, colisões de campanha integradas, colocação real de inimigos ou mechs abandonados no mundo, nem fluxo de transição entre fases usando o mech pilotado. Essas partes serão implementadas em incrementos separados, sem alterar a pista do Modo Treino enquanto a integração não estiver validada.

## Construtor Babylon.js (primeiro incremento)

O módulo `src/campaign/scene-builder.js` recebe uma cena Babylon.js e uma fase validada pelo schema. Para cada item de geometria, cria um box 3D com largura, altura e profundidade reais, posição XYZ, material opcional resolvido por callback e colisão configurada explicitamente.

O construtor devolve:
- raiz transformável da fase;
- lista de meshes criadas;
- cópias dos descritores de atores (incluindo mechs neutros pilotáveis);
- spawn e saída;
- método `dispose()` para liberar os recursos da fase.

Se a construção falhar no meio, os meshes já criados e a raiz são descartados para não deixar geometria parcial na cena.

Este primeiro incremento é um construtor de geometria modular/graybox, não a reconstrução artística da primeira imagem. A composição exata do mapa será feita após conferir a referência visual original e definir medidas, caminhos, alturas e profundidade. O construtor ainda não instancia IA, pickups ou mechs no mundo; apenas devolve seus descritores para integração posterior.


## Estruturas sólidas e destrutíveis

A geometria pode declarar opcionalmente `destructible: { maxHealth }`. Essa propriedade só é válida em objetos sólidos (`collidable: true`) que não sejam decoração. Portanto, a colisão e a destrutibilidade são conceitos separados: uma estrutura sólida sem esse campo continua indestrutível; uma estrutura com esse campo bloqueia a passagem enquanto tiver vida.

O módulo `src/campaign/destruction.js` controla vida, dano e reparo de uma estrutura. Ao chegar a zero, desativa a colisão e oculta/desabilita o mesh, permitindo a passagem. O construtor registra essas estruturas em `built.destructibles` e pode emitir o callback `onStructureDestroyed`. O dano ainda precisa ser conectado às armas e ao sistema de combate da campanha; esta etapa fornece o contrato e o comportamento isolado, não declara que o combate já esteja integrado.


## Encaminhamento de impactos das armas (ponte da campanha)

O módulo `src/campaign/damage-router.js` recebe o mesh atingido pelo sistema de colisão do projétil e só encaminha dano quando os metadados identificam simultaneamente a fase ativa e uma estrutura marcada como destrutível. O dano é aplicado ao controlador correspondente ao ID exato da estrutura.

Impactos sem metadados de campanha, em meshes indestrutíveis, pertencentes a outra fase ou em uma fase já encerrada são ignorados. Isso mantém o Modo Treino fora do caminho de dano da campanha. O módulo não cria projéteis nem detecta colisões sozinho: o runtime de combate da campanha deverá chamar `applyImpact({ mesh, damage, source })` somente depois de confirmar o impacto físico.


## Adaptador de impacto de projéteis da campanha

O módulo `src/campaign/projectile-impact.js` recebe o mesh que o motor de colisão identificou como atingido. Se for geometria sólida da fase ativa, marca o projétil como bloqueado. Se também for destrutível, encaminha o dano ao `MWCampaignDamageRouter`. Paredes sólidas indestrutíveis bloqueiam o projétil sem receber dano. Objetos de treino, objetos de outra fase e geometrias não sólidas não são tratados por esse adaptador.

O módulo é uma fronteira de integração: o sistema de projéteis precisa chamar `resolveProjectileHit({ mesh, damage, source, projectile })` após detectar o contato e encerrar/ricochetear o projétil conforme o resultado. Ele não cria projéteis nem faz raycast automaticamente; a integração ao loop de combate da campanha ainda depende do runtime que instancia os atores e armas.


## Runtime isolado da campanha

O módulo `src/campaign/runtime.js` orquestra a criação e o descarte de uma fase: constrói a geometria, cria o roteador de dano, conecta o adaptador de impacto de projéteis e delega a instanciação dos atores a um `actorFactory` injetado. Isso permite adicionar implementações de inimigos e mechs abandonados sem acoplar o Modo Treino ao runtime da campanha.

O runtime expõe `load(stage)`, `handleProjectileCollision(hit)`, `actors`, `stageId` e `dispose()`. Um impacto em geometria sólida é comunicado ao projétil para encerrá-lo ou permitir tratamento específico. Ao trocar ou encerrar a fase, o runtime descarta adaptadores, atores e geometria anteriores.

Limites: ainda não há definições concretas de inimigos/mechs conectadas ao `actorFactory`, nem loop de disparo ou detecção física de projéteis integrado ao jogo. O chamador deve fornecer o mesh de colisão confirmado pelo motor e o dano da arma. O runtime é uma camada de composição testável, não uma campanha jogável pronta.

## Estado exclusivo do mech pilotado na campanha

O módulo `src/campaign/mech-state.js` mantém a definição e o loadout do mech atual em uma chave própria (`metal-warriors.campaign-mech`). Ele não lê nem grava a chave da garagem, não consome peças do inventário e não altera os sete slots. O estado aceita o mech original como início e substitui o estado quando o jogador assume um mech abandonado; ao recriar o serviço com o mesmo armazenamento, o mech de campanha pode ser restaurado na fase seguinte.

## Fábrica de atores da campanha

O módulo `src/campaign/actor-factory.js` oferece a fronteira para instanciar inimigos e mechs neutros por adaptadores `spawnEnemy` e `spawnMech`. Mechs neutros recebem `pilotable` e um método `claim()`; assumir um deles exige resolver seu loadout e um adaptador `transferControl`, que transfere o controle no motor do jogo e registra a definição/loadout no estado exclusivo da campanha.

Esta etapa implementa contratos e testes de domínio, mas não conecta modelos reais do hangar/inimigos: o HTML atual ainda é o Modo Treino e não contém uma cena jogável de campanha. A integração real exige fornecer adaptadores que usem as rotinas concretas de spawn, animação, armas, física e controle do jogo. O estado persistido também não modifica a garagem nem promove peças abandonadas ao inventário permanente.

## Ponte com os modelos 3D existentes

O HTML de desenvolvimento já continha `createAbandonedUnitModel3D(loadout)`, que constrói um mech neutro usando o mesmo gerador de peças 3D do jogo. A integração agora expõe essa rotina por `window.MWCampaignVisuals.createNeutralMech(descriptor, context)` e adiciona `src/campaign/visual-adapter.js` para conectá-la à fábrica de atores.

A ponte exige um loadout visual completo no descritor (tipo de corpo, cabeça e braço direito; demais peças conforme a classe), cria o modelo na cena Babylon.js atual, aplica o alinhamento geométrico ao solo e o posiciona sob a raiz da fase. O descarte libera a hierarquia criada. A fábrica pode agora instanciar somente mechs neutros sem exigir que um adaptador de inimigos já esteja pronto.

**Limite desta integração:** isso conecta a geometria visual real, mas não transforma automaticamente o ator em personagem controlável. Transferência de input, movimento, colisões de personagem, HP, animações, armas e IA ainda precisam de adaptadores específicos. O Modo Treino permanece inalterado em seu fluxo de jogo e a ponte não é chamada automaticamente durante o treino.


## Controlador exclusivo do jogador na campanha

O módulo `src/campaign/player-controller.js` implementa uma máquina de estados separada do Modo Treino. Ele recebe o piloto, os mechs de campanha e adaptadores explícitos para criar o mech original, transferir controle, dirigir o piloto ou mech e avançar cada rig no tempo.

- `initialize()` restaura o estado da campanha e cria o mech inicial da sessão.
- `enterMech(actorId)` valida se o ator está disponível e é pilotável antes de transferir controle.
- `exitMech()` salva o estado do mech e devolve o controle ao piloto.
- `switchToOriginal()` permite retornar ao mech original por meio do adaptador de definição original.
- `applyInput(input)` e `step(dt)` encaminham comandos apenas ao rig ativo.
- `saveForNextStage()` grava a configuração e os pontos de vida do mech pilotado para a próxima fase.

O estado exclusivo `metal-warriors.campaign-mech` agora usa versão 2, migra registros da versão 1 e guarda HP/maxHP sem tocar na garagem ou no inventário. A troca de controle tenta reverter para o rig anterior se o adaptador falhar.

**Limite importante:** o controlador é uma camada de domínio pronta para receber os adaptadores reais; ainda não foi conectado ao teclado, física, animações, armas ou loop de renderização do jogo. A ponte visual de mechs abandonados já existente não implementa esses comportamentos. Por isso, não se deve considerar a pilotagem funcional no navegador até a próxima integração com os sistemas reais da campanha. O Modo Treino permanece intocado.


A fábrica de atores expõe também `getActor(id)`, permitindo ao controlador de jogador consultar o descritor e a instância visual do mesmo ator sem duplicar registros. O controlador aceita essa fábrica como registro de atores. Essa conexão fecha a interface de domínio; os adaptadores de controle ainda precisam ser implementados contra a física e os sistemas de combate reais da campanha.


## Controle e jogabilidade da campanha

O módulo `src/campaign/gameplay-adapter.js` adiciona uma camada de jogabilidade própria, sem ler ou modificar `state`, `playerGroup`, `playerPos`, `playerVel` ou os controles do Modo Treino.

- Cria um rig separado para o piloto e um colisor físico próprio para cada mech pilotado.
- Usa as colisões do Babylon.js (`moveWithCollisions`) contra a geometria sólida da fase.
- Mantém o movimento lateral no eixo X, salto/gravidade no eixo Y e profundidade fixa no eixo Z.
- Entrada: A/D ou setas para deslocar, W/S para mirar, Espaço para saltar, J/K para disparar e E para entrar/sair. No modo piloto, E entra no mech neutro próximo; sem mech neutro próximo, retorna ao mech original.
- Disparos são entidades independentes, fazem raycast e enviam impactos ao runtime da campanha. O estado entre fases também registra se o jogador terminou controlando um mech ou a pé, restaurando o mesmo modo no início da próxima fase. Os perfis de arma (dano, velocidade, recarga e offsets) precisam ser fornecidos por `resolveMechStats` a partir dos dados reais das peças. O adaptador expõe `saveForNextStage()` e também salva automaticamente antes de `dispose()`, liberando os rigs temporários da sessão.
- Estatísticas de HP e movimento também são obrigatoriamente fornecidas por `resolveMechStats`; não há números de balanceamento inventados dentro do adaptador.
- Câmera e animações podem ser ligadas por callbacks próprios, sem depender do loop de animação do treino.

O módulo já é carregado pelo `index.html`, mas ainda é uma API de sessão: a inicialização de uma fase oficial precisa fornecer cena, spawn, fábrica de atores, definição do mech original, resolução de atributos/armas e runtime ativo. Ainda não existe o fluxo de seleção/início da campanha que crie esses objetos e chame `MWCampaignGameplay.create`; portanto, a pilotagem ainda não está disponível no menu/jogo em execução. O Editor multiplayer e o Modo Treino permanecem separados.


## Sessão de campanha

O módulo `src/campaign/session.js` reúne o schema, runtime de cenário, fábrica de atores, estado do mech e gameplay em uma única API `MWCampaignSession.create(...)`. Ele recebe uma fase validada, a cena Babylon, a definição do mech original, adaptadores de estatísticas e os callbacks de criação de inimigos/objetos. A sessão oferece `update(dt)`, `setEnabled(bool)`, `saveForNextStage()`, `completeStage()` e `dispose()`.

A sessão já está carregada pelo HTML modular. Ela não é iniciada automaticamente: o futuro fluxo de campanha deve chamar `MWCampaignSession.create` ao entrar em uma fase e encaminhar o delta de tempo do loop da campanha para `session.update(dt)`. Isso evita interceptar ou substituir o loop do Modo Treino. A seleção de fases e os mapas oficiais ainda precisam ser ligados a essa API.


## Catálogo de mapas e diretor de campanha

Os módulos `src/campaign/stage-registry.js` e `src/campaign/director.js` separam o catálogo de mapas da progressão e da sessão em execução.

- `MWCampaignStageRegistry.create()` cria um catálogo que só aceita mapas validados pelo schema 2.5D. IDs duplicados são rejeitados e as definições registradas são congeladas profundamente.
- `MWCampaignDirector.create({registry, progression, createSession})` inicia a fase disponível, continua uma campanha salva, encaminha o delta de tempo, conclui a fase atual, avança sequencialmente e permite sair sem apagar o progresso.
- O HTML modular carrega ambos os módulos e expõe `MWRegisterCampaignStage(stage)`, `MWConfigureCampaignDirector(adapters)`, `MWStartCampaign()`, `MWContinueCampaign()`, `MWCompleteActiveCampaignStage()`, `MWExitCampaign()`, `MWResetCampaign()` e `MWGetCampaignSnapshot()`. Um novo início após reset limpa apenas o estado temporário do mech de campanha; não toca na garagem nem no inventário permanente.
- O botão **Campanha** abre o seletor e apresenta o estado das fases registradas. O botão não inventa mapas: quando o catálogo está vazio, informa que os mapas oficiais ainda precisam ser cadastrados. A configuração da progressão exige as 12 fases cadastradas, uma por imagem de referência, para evitar salvar um progresso parcial incompatível com a campanha completa.
- Ao iniciar uma sessão, o mundo visual do Modo Treino é temporariamente ocultado e sua visibilidade/câmera são restauradas ao sair. O loop de treino é pausado enquanto o diretor tem uma sessão ativa; o loop de renderização continua compartilhado, sem substituir o controlador de treino.
- `MWConfigureCampaignDirector(adapters)` exige `adapters.resolveMechStats(descriptor, context)`, que deve devolver HP máximo, parâmetros de movimento e perfis de disparo coerentes com as peças reais. Adaptadores de inimigos/objetos também são necessários quando o mapa os contiver.

Exemplo de integração quando os dados e adaptadores oficiais estiverem disponíveis:

```js
window.MWRegisterCampaignStage(stageDefinition);
window.MWConfigureCampaignDirector({
  resolveMechStats: resolveCampaignMechStats,
  spawnEnemy: spawnCampaignEnemy,
  spawnOther: spawnCampaignObject
});
window.MWStartCampaign();
```

**Estado atual:** a seleção, o catálogo, a progressão e a ponte de sessão estão implementados, mas o repositório ainda não contém as 12 definições oficiais de cenário nem os adaptadores reais de balanceamento/IA/animação. Por isso, o menu informa quando não há mapas cadastrados e não permite iniciar uma fase fictícia. A conclusão da fase pode ser acionada pela API `MWCompleteActiveCampaignStage()`; o gatilho físico no portal de saída será ligado quando os mapas oficiais definirem sua geometria e interação.

## Modo cooperativo escalável (1–8 jogadores)

O módulo `src/campaign/cooperative-scaling.js` estabelece o contrato de balanceamento cooperativo da campanha, separado do Modo Treino e do Editor multiplayer.

- O roster aceita de 1 a 8 jogadores ativos, com IDs não vazios e únicos. A entrada do jogo encaminha `cooperativePlayerIds` fornecido em `MWConfigureCampaignDirector(adapters)`; antes de iniciar a sessão, o roster também pode ser definido por `MWSetCampaignPlayers(ids)`. O estado pode ser consultado por `MWGetCampaignCooperativeSnapshot()` e `MWGetCampaignEncounterSnapshot()`.
- A escala é calculada a partir do número de jogadores: orçamento de inimigos, multiplicador de encontros, extensão de fase e ondas de reforço.
- O perfil de um jogador preserva os valores-base. Com mais jogadores, o orçamento cresce gradualmente; o runtime de inimigos deverá consumir esse orçamento ao montar encontros e reforços, sem presumir spawns simultâneos.
- Cada pickup possui uma chave por fase e identidade do item. A primeira reivindicação válida registra jogador e recompensa; reivindicações seguintes da mesma peça são recusadas. A regra é de equipe, não uma cópia por participante.
- `MWCampaignSession` expõe `getCooperativeSnapshot()`, `getCooperativeScaling()`, `setCooperativePlayers(ids)` e `claimSharedPickup(pickupId, playerId, rewardId)`.

O módulo `src/campaign/encounter-director.js` agora agenda encontros comuns a partir de `stage.encounters`. Cada ponto de spawn precisa apontar para uma geometria sólida calibrada (`anchorId`) e pode aplicar um deslocamento explícito; cada unidade referencia um `enemyDefinitionId` e um ponto de spawn cadastrado. A sessão resolve a posição mundial do anchor no runtime, aplica o multiplicador cooperativo às composições, acrescenta ondas de reforço e aguarda a derrota de todos os inimigos antes de avançar. A sessão agora oferece um adaptador interno para o ciclo real de inimigos: cria o ator pela fábrica visual registrada, resolve o perfil de IA do catálogo, conecta o comportamento de combate e usa o ID do ator como identidade do encontro. Adaptadores externos `spawnEncounterEnemy`/`despawnEncounterEnemy` continuam podendo substituir esse caminho. Ao eliminar um inimigo interno, a sessão remove seu comportamento, colisor e instância visual; ao encerrar a fase, descarta todos os atores restantes. O spawn ainda depende de uma ponte visual `MWCampaignVisuals.createEnemy`, de uma definição com perfil de IA e de anchors calibrados no mapa. Roster só pode mudar antes do início dos encontros.

A escala já está conectada ao subsistema de defesa por ondas: cada unidade de onda recebe o multiplicador de inimigos e o número calculado de reforços é acrescentado como ondas adicionais, copiando a composição da última onda em meia carga antes do multiplicador. O roster pode ser atualizado enquanto a defesa ainda está em estado `ready`; depois do início das ondas, fica bloqueado para evitar que a contagem de inimigos mude no meio do confronto. A coleta de pickup passa pelo registro compartilhado da sessão antes de notificar o adaptador de recompensa. Para partidas com host, `MWCampaignSession` aceita `claimPickupAuthority(request)`, que pode responder de forma síncrona ou assíncrona; o pickup só desaparece depois da confirmação. O host pode distribuir o registro confirmado aos clientes por `applySharedPickupClaim(claim)`, que aplica o estado de forma idempotente e rejeita reivindicações conflitantes ou jogadores fora do roster. No modo de rede, a coleta passa pelo protocolo `pickup-claim`/`pickup-result`: o cliente envia a intenção, o host valida fase, peça, recompensa e identidade do remetente, registra somente a primeira reivindicação válida e transmite o resultado a todos os clientes. Confirmações repetidas não concedem uma segunda recompensa; todos os clientes marcam a peça como coletada, mesmo os que não solicitaram a coleta. O jogador local é inferido do `localPlayerId` da conexão quando o evento não fornece identidade.

### Protocolo de sincronização host/cliente

O módulo `src/campaign/network-sync.js` implementa um protocolo de transporte injetável (`MWCampaignNetworkSync`) para sessões de campanha. O adaptador de transporte deve fornecer `subscribe(handler)` e `send(message)`; no host, também deve fornecer `broadcast(message)`. Cada conexão usa `role` (`host` ou `client`), `sessionId`, `localPlayerId`, `playerIds` e, opcionalmente, `hostPlayerId`, `tickInterval` e `interpolationRate`.

- Clientes enviam snapshots do próprio piloto/mech ao host; o host valida a identidade contra o roster e retransmite o estado dos participantes.
- O host publica snapshots de inimigos com posição atual, posição/definição de spawn, direção, HP e estado das peças. Quando um ID dinâmico aparece pela primeira vez, o cliente cria o ator usando o catálogo visual da campanha; snapshots seguintes atualizam seu estado. Quando o ID deixa de existir no snapshot autoritativo, o cliente descarta o ator dinâmico correspondente. Posições remotas são interpoladas.
- A IA e o dano de inimigos ficam sob autoridade do host. Clientes enviam intenções de dano ao host; essas intenções só são aplicadas quando `authorizeCombatIntent(intent)` retorna `true`. Esse adaptador precisa validar dano, arma, alcance, cadência e legitimidade do atacante usando dados confiáveis do host.
- `MWCampaignGameplay` agora cria e atualiza avatares remotos dentro da cena: um piloto humanoide quando `mode` é `pilot` e o modelo de mech existente quando `mode` é `mech` e o snapshot contém loadout. O snapshot de jogador inclui o loadout ativo; mudanças de modo/definição recriam a representação, posição e direção são atualizadas por interpolação e os visuais são descartados ao encerrar a sessão. `applyRemotePlayerState(state)` continua disponível como callback adicional de integração. `onNetworkEnemySpawn(state)`, `onNetworkEnemyState(state)` e `onNetworkEnemyDespawn(actorId)` permitem observar o ciclo dos inimigos. O cliente não inicia seu próprio diretor de encontros: os spawns de encontro são iniciados pelo host e replicados. `onNetworkError(error)` recebe falhas de envio e de callbacks do transporte.
- O roster é definido ao conectar a sessão. O host pode remover explicitamente um participante com `session.removeNetworkPlayer(playerId)`. Além disso, snapshots `player-state` funcionam como heartbeat: se um cliente ficar silencioso por mais de `playerTimeout` (8 segundos por padrão, configurável ao criar o sync), o host marca sua saída, remove seu avatar e o exclui dos próximos snapshots. `onRemotePlayerDespawn(playerId)` é disparado no host e nos clientes; `onPlayerTimeout(playerId)` permite à integração registrar a expiração. O transporte ainda deve propagar o encerramento de conexão quando disponível.

**Limites atuais da rede:** o repositório fornece o protocolo e os pontos de integração, mas não inclui um transporte WebSocket/WebRTC, serviço de lobby, autenticação ou servidor dedicado. Os avatares remotos básicos já são criados pela camada de gameplay; ainda precisam de animações dedicadas e de validação visual em partidas reais. A replicação de inimigos dinâmicos agora cria e remove atores no cliente a partir de snapshots do host, mas depende de catálogo/ponte visual disponível no cliente e de IDs/definições compatíveis. Alvos de IA para todos os pilotos remotos e estado completo de projéteis/objetivos/defesa ainda precisam ser ligados. Portanto, o protocolo é uma base de sincronização testável, não uma declaração de multiplayer online pronto.

**Limite desta etapa:** a infraestrutura de domínio, a disputa autoritativa da peça única, a replicação de confirmações, os avatares remotos básicos, a replicação de inimigos dinâmicos, a remoção explícita e o timeout de heartbeat possuem implementação e testes de domínio. O timeout só funciona enquanto o loop de atualização da sessão host estiver ativo e recebendo `dt`; ele não substitui o transporte real nem uma camada de reconexão. Continuam ausentes transporte real, lobby, autenticação e servidor dedicado. Os encontros só podem ser ativados em mapas com anchors calibrados e inimigos com visuais/IA registrados. Portanto, isto ainda não declara o modo cooperativo online funcional.


### Integração do roster e duração dos objetivos

O diretor de campanha agora aceita `cooperativePlayerIds` na criação e encaminha o roster para cada sessão. `MWCampaignDirector.setCooperativePlayers(ids)` valida de 1 a 8 IDs únicos e encaminha a alteração à sessão ativa; a sessão continua responsável por rejeitar mudanças após o início das ondas. Se a sessão rejeitar a alteração, o diretor preserva o roster anterior.

Objetivos do tipo `survive` recebem `survivalDurationMultiplier` no rastreador. A sessão usa o multiplicador de duração calculado pelo perfil cooperativo; objetivos de resgate, destruição, eliminação e defesa mantêm suas metas originais. No perfil solo, a duração não muda.

**Limite atual:** este incremento encaminha o roster e aplica extensão a objetivos temporizados, mas não cria conexões de rede, lobby ou sincronização de autoridade. A expansão dos encontros comuns continua pendente e depende de spawns/anchors calibrados em cada mapa oficial.
