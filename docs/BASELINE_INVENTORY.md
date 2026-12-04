# Inventário estático da versão-base 4.8

Referência: `metal_warriors_arena_4_8.html` na branch `refactor/metal-warriors-modular`, blob SHA `a5546de43daf9bf2c07a6e946714d279dd66d917`.

Este inventário foi produzido por leitura estática do HTML e dos scripts. As linhas são referências da versão-base; mudarão quando houver extrações. A classificação é funcional, não representa ainda um grafo de dependências validado.

## Estrutura de carregamento

| Bloco | Linhas aproximadas | Conteúdo |
|---|---:|---|
| Script 1 | 1–18 do bloco | Carregamento/fallback inicial do Babylon.js |
| Script 2 | 1–60 do bloco | Inicialização e fallback/boot |
| Script principal | 1–6.390 do bloco | Estado, entidades, combate, construção 3D, física, renderização e UI |

- 3 blocos inline de JavaScript.
- Nenhum `import` ES Module no baseline.
- Eventos observados: `error`, `resize`, `keydown`, `keyup`, `click`, `change`, `pointerdown`, `pointerup`, `pointercancel`, `pointerleave`, `pointermove`, `engine-start-babylon`, `engine-start-2d`.
- Ciclos assíncronos observados: `setTimeout` e `requestAnimationFrame`.
- API Babylon identificada na varredura simples: `BABYLON.Engine`; outras APIs podem estar acessadas por referências indiretas/aliases.

## Funções nomeadas por área

| Área candidata | Funções e linhas |
|---|---|
| Boot e fallback | `finishWithBabylon` 480; `finishWith2D` 486; `trySource` 501 |
| UI e áudio | `toast` 738; `ensureAudioCtx` 749; `playNoiseBurst` 768; `playHumanScream` 785; `playSynth` 808 |
| Recursos e cenário | `createProceduralCanvasTexture` 885; `isSharedMat` 956; `disposeNodeTree` 979; `setupArenaData` 997; `isDoorPassable` 1068; `createSimpleColorMat` 1072 |
| Partículas e efeitos | `spawnParticle` 1094; `spawnBlastMark` 1126; `spawnFireball` 1163; `spawnExplosionDebris` 1197; `spawnAreaExplosion` 1274; `spawnBloodPool` 1335; `spawnHitSparks` 1351; `spawnImpactHole` 1377; `spawnMeleeSwing` 1398; `spawnHologramClone` 1425; `spawnReflectorVortex` 1466; `spawnPetUnit` 1498; `clearAllPets` 1708 |
| Ações especiais e mira | `createGrappleLineMesh` 1717; `startGrappleArm` 1725; `cancelGrappleArm` 1766; `startRocketFist` 1777; `finishRocketFist` 1828; `executePhaseBlinkTeleport` 1838; `computeAimDirection` 1934 |
| Dano e objetos de combate | `syncCurrentUnitHpStorage` 1973; `updateDamageVisualState` 1981; `applyDamageToPlayer` 2013; `spawnDroppedArm` 2085; `spawnDeployedMine` 2112; `spawnProjectile` 2178; `spawnOilPool` 2297; `spawnStuckStake` 2312; `spawnMicroBlackHole` 2338; `createLaserLineMesh` 2368; `spawnBouncingLaserLine` 2377; `spawnEmpExpandingCircle` 2397 |
| Armas | `canCurrentUnitAttack` 2417; `fireRightWeapon` 2426; `fireLeftOrDrill` 2466 |
| Geometria e construção de mechs | `createModularGeo` 2812; `addPart` 2865; `createHead3D` 2887; `createPilotHumanGroup3D` 2987; `attachRightWeapon3D` 3037; `attachLeftWeapon3D` 3077; `attachDrill3D` 3150; `createMechClassGroup3D` 3188; `createAbandonedUnitModel3D` 3390; `alignUnitGeometryToGround` 3410; `buildProceduralUnit` 3420 |
| Catálogo, equipes e HUD | `populateCatalogSelectors` 3541; `fillSelect` 3542; `isMechVisibleForTeam` 3569; `syncMechVisibilityRules` 3573; `updateHudLabels` 3606; `setTeam` 3662; `clearDetachedFlyerShield` 3681; `createDetachedShieldMesh` 3688; `updateShieldAndStealth` 3704; `togglePilotEject` 3876 |
| Fases e inimigos | `spawnTargetDummy` 3992; `clearAllTargets` 4197; `populateStageEnemies` 4204; `setStage` 4218 |
| Física e movimento da aranha | `isPointBlockedBySolid` 4227; `getSpiderWorldAimDir` 4239; `getMuzzleAndAimWorld` 4262; `snapSpiderToSurface` 4302; `detachSpiderToAir` 4318; `updatePlayerPhysics` 4331 |
| Ações e atualização de combate | `updateLeftArmAction` 4908; `updateWeaponsAndCombat` 5011 |
| Renderização e câmera | `updateHudStatusBars` 6419; `updateCameraFollow` 6464; `buildArena3D` 6489; `draw2DScene` 6536; `initBabylonEngine` 6581; `init2DFallback` 6639; `loop2D` 6657 |
| UI e controles | `bindUIEvents` 6670; `selectQuickClass` 6686; `bindHoldButton` 6856; `updateJoy` 6876; `resetJoy` 6904 |

## IDs de interface encontrados

O baseline contém 49 IDs HTML únicos. Referências encontradas no JavaScript:

```text
diag-error-banner, diag-error-list, toast-banner, stage-wrap,
unlock-count-label, hud-stage, hud-unit-label, team-dot, hud-hp,
box-left-arm, box-drill, hud-special-name, touch-shield, bal-title,
bal-desc, bal-dmg, bal-cd, bal-trade, sel-body, gameover-modal,
hud-special-status, hud-special-bar, hud-shield-status, hud-render-mode,
canvas-2d-fallback, sel-head, sel-right-arm, sel-left-arm, sel-drill,
hangar-panel, btn-toggle-hangar, btn-close-hangar, btn-next-stage,
btn-unlock-all, btn-eject-pilot, btn-cam-mode, btn-sound-toggle,
btn-fullscreen, btn-spawn-dummy, btn-toggle-diag, btn-close-diag,
btn-restart-game, virtual-joystick, joystick-knob
```

Nota: a lista acima contém as referências JS consultadas por `getElementById`; o total de IDs HTML também inclui elementos não consultados por esse método. Todos os IDs devem ser preservados durante a extração inicial.

## Estado compartilhado que exige análise antes de separar

A varredura identificou referências centrais a estado, cenário e engine, incluindo:

- Estado/jogo: `state`, `keys`, `touchInput`, `playerPos`, `playerVel`.
- Engine/renderização: `engine`, `scene`, `camera`, `glowLayer`, `ctx2D`.
- Mech: `playerGroup`, `playerBodySpinGroup`, `playerPivots`, `playerShieldMesh`.
- Mundo/física: `colliders`, `wallClimbZones`, `ceilingZones`, `spiderClimbZones`, `spiderCeilingZones`, `platformZones`, `arenaDoors`, `depthLayers`.
- Combate/efeitos: `projectiles`, `particles`, `droppedArms`, `targets`, `meleeSwings`, `grappleState`, `rocketFistState` e coleções de efeitos.

A existência de nomes globais não deve ser presumida apenas por uma busca textual: é necessário validar escopo lexical e fechamento de dependências ao extrair cada módulo.

## Fronteiras iniciais recomendadas

1. **Boot/configuração:** carregamento Babylon, fallback e inicialização.
2. **Áudio:** contexto e síntese sonora, com API pequena.
3. **UI utilitária:** toast e bindings, sem mover regras de gameplay junto.
4. **Recursos/efeitos:** texturas Canvas, materiais, descarte e partículas.
5. **Construção de mechs:** geometria, montagem e anexos, após mapear dependências do catálogo e estado.
6. **Combate:** separar projéteis/efeitos de regras de disparo e dano.
7. **Física:** mover apenas após estabelecer interfaces de estado e colisores.
8. **Loop/renderização:** por último, pois depende de praticamente todos os subsistemas.

## Limites desta auditoria

- Não houve execução em navegador nem teste automatizado nesta etapa.
- Não foi calculado ainda um grafo AST completo de importações/leituras/escritas.
- A busca por declarações é aproximada e inclui funções/variáveis locais; não deve ser interpretada como contagem de globais.
- As categorias são hipóteses de extração e devem ser confirmadas com testes e leitura de cada dependência.
