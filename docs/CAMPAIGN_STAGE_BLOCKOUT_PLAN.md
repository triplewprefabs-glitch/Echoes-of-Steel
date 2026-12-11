# Planejamento de blocagem 3D — campanha Metal Warriors

Este documento transforma as 12 referências externas em requisitos de construção para cenários jogáveis. É um plano de blocagem, não uma declaração de que as fases já estão implementadas.

## Regras globais de construção

1. **Perspectiva e controle:** jogo lateral 2.5D. O eixo X é o avanço lateral; Y é altura; Z é profundidade de cenário. A jogabilidade não deve virar exploração livre em 3D.
2. **Geometria real:** pisos, plataformas, paredes, tetos, colunas, rochas, estruturas e obstáculos devem ter volume e colisão próprios. A imagem de referência nunca será usada como substituto do cenário 3D.
3. **Camadas de profundidade:** separar primeiro plano jogável, estruturas intermediárias e fundo visual. Elementos de fundo não podem bloquear o jogador nem receber impactos por engano.
4. **Percurso fiel:** preservar a topologia de cada mapa: corredores, desníveis, poços, rotas superiores/inferiores e grandes salas. Não reduzir mapas verticais a corredores planos.
5. **Colisão explícita:** todo elemento sólido deve declarar colisão. Decoração distante deve ser não colidível. Plataformas devem ter espessura suficiente e colisão estável por cima e pelas laterais.
6. **Destruição:** estruturas destrutíveis devem continuar bloqueando passagem e projéteis até sua vida chegar a zero. A destruição precisa atualizar mesh e colisão juntos. Não tornar todo cenário destrutível por padrão.
7. **Escala:** usar uma unidade de mundo consistente com o tamanho do piloto e dos mechs. A escala definitiva deve ser calibrada em uma sala de teste antes de converter comprimentos de cada mapa.
8. **Caminho jogável:** definir spawn, saída, checkpoints, limites do mundo e rotas acessíveis antes de distribuir decoração, inimigos ou recompensas.
9. **Campanha independente:** estes mapas são fases oficiais; o Editor de Mapas continua exclusivo para mapas multiplayer. O Modo Treino não deve ser modificado por estas definições.
10. **Créditos:** as referências são mapas de Metal Warriors para SNES publicados no VGMaps, com Spanettone indicado como criador. Consultar a página de origem e seus termos antes de distribuir cópias locais das imagens.
11. **Peça da campanha:** cada fase jogável deve conter exatamente um ator `pickup`, com `rewardId` válido. O pacote de calibração só pode ser importado como fase jogável quando houver uma única peça; não duplicar a recompensa em coop. A validação de fase jogável rejeita zero ou mais de uma peça.

## Fases e requisitos de blocagem

### Fase 01 — Mission One: Rescue On Axis 5
Fonte: https://vgmaps.de/maps/view?m=10211

**Leitura da referência:** instalação tecnológica extensa e predominantemente horizontal, com teto e piso industriais, salas técnicas, passagens estreitas, plataformas internas e grandes aberturas/poços em trechos do percurso.

**Blocagem 3D:**
- Construir um corredor industrial principal dividido em setores, sem transformar todo o piso em uma única caixa.
- Criar salas laterais, plataformas elevadas, passagens estreitas e ao menos os vazios verticais que aparecem na composição.
- Separar paredes/tetos de fundo das estruturas que realmente fecham o caminho.
- Usar módulos de painéis, vigas, dutos e grades como prefabs visuais, mantendo colisores simplificados.
- Marcar superfícies técnicas e blocos de estrutura como candidatos a destruição somente quando a mecânica de combate for validada.

**Risco de implementação:** cenário visualmente denso; excesso de colisores pequenos pode prejudicar movimentação e tiros. Preferir colisores agrupados por estrutura.

### Fase 02 — Mission Two: Boarding Party
Fonte: https://vgmaps.de/maps/view?m=10212

**Leitura da referência:** interior de nave em uma extensão horizontal longa, com grande área superior azul, compartimentos inferiores, plataformas e conjuntos repetidos de maquinário.

**Blocagem 3D:**
- Definir um casco/interior contínuo com percurso principal lateral.
- Reproduzir os compartimentos inferiores e as diferenças de altura como plataformas e paredes independentes.
- Criar conjuntos repetidos de máquinas como prefabs, sem usar cada detalhe de sprite como colisor.
- Reservar áreas de passagem entre compartimentos e impedir que elementos decorativos fechem essas rotas.
- Diferenciar portas/aberturas reais de painéis apenas visuais.

**Risco de implementação:** repetição modular não pode apagar as mudanças de altura nem criar plataformas com lacunas invisíveis.

### Fase 03 — Mission Three: War On The Rock
Fonte: https://vgmaps.de/maps/view?m=10213

**Leitura da referência:** grande trecho rochoso/escuro conectado a uma área industrial fortificada, com uma transição entre espaço aberto e estruturas construídas.

**Blocagem 3D:**
- Criar terreno rochoso irregular em segmentos de volume, não uma imagem plana.
- Construir a instalação industrial como estruturas sobrepostas ao terreno, com entradas, pisos internos e passagens.
- Fazer a transição entre rocha e metal legível, com colisões contínuas.
- Manter os vazios escuros como espaço vazio real quando forem passagens; não preencher automaticamente com blocos.
- Usar rochas decorativas em camadas de fundo sem colisão.

**Risco de implementação:** diferenciar silhueta visual de superfície caminhável; rocha inclinada exige colisores simplificados e testados.

### Fase 04 — Mission Four: Ship Defense
Fonte: https://vgmaps.de/maps/view?m=10214

**Leitura da referência:** uma nave de grande porte ocupa praticamente toda a composição, com convés superior, volumes de casco, torres/armamentos e áreas de diferentes alturas.

**Blocagem 3D:**
- Tratar a nave como o próprio cenário e como um conjunto de prefabs estruturais.
- Criar convés caminhável, degraus, torres, saliências e seções do casco com profundidade.
- Separar armamentos/antenas decorativos de objetos interativos.
- Delimitar as bordas do convés e áreas de queda; não permitir que o jogador atravesse o casco.
- A nave deve ter colisores maiores e estáveis, não uma colisão por pixel.

**Risco de implementação:** a silhueta externa tem muitas saliências; o caminho do jogador deve ser claro e não ficar preso em detalhes cosméticos.

### Fase 05 — Mission Five: Frontal Assault
Fonte: https://vgmaps.de/maps/view?m=10215

**Leitura da referência:** terreno nevado com montanhas ao fundo, solo irregular, estruturas industriais e plataformas conectadas em alturas variadas.

**Blocagem 3D:**
- Montar uma rota lateral sobre terreno rochoso/neve, com elevações e depressões.
- Montanhas distantes são fundo visual; cristas próximas podem ser geometria sólida quando delimitarem o caminho.
- Criar estruturas industriais e plataformas metálicas como peças separadas do terreno.
- Usar material de neve/rocha por regiões, sem depender de um único plano texturizado.
- Prever bordas e quedas legíveis em áreas elevadas.

**Risco de implementação:** não usar malha de terreno excessivamente irregular sob os pés; manter superfícies de apoio previsíveis para mechs e piloto.

### Fase 06 — Mission Six: Jungle War 1
Fonte: https://vgmaps.de/maps/view?m=10216

**Leitura da referência:** percurso horizontal de selva com vegetação densa, ruínas/instalações e estruturas tecnológicas parcialmente integradas ao terreno.

**Blocagem 3D:**
- Criar uma base de terreno contínua com elevações controladas.
- Vegetação em primeiro plano deve ser decoração não colidível, salvo troncos/obstáculos explicitamente definidos.
- Ruínas, plataformas e estruturas tecnológicas devem ter volume e colisões próprias.
- Variar a altura do solo e criar passagens entre áreas naturais e artificiais.
- Distribuir vegetação em camadas de profundidade para dar volume sem bloquear a mira.

**Risco de implementação:** folhagem e galhos não devem gerar colisões invisíveis nem bloquear projéteis por acidente.

### Fase 07 — Mission Six: Jungle War 2
Fonte: https://vgmaps.de/maps/view?m=10217

**Leitura da referência:** instalação subterrânea em caverna, com corredores em vários níveis, maquinário, plataformas, poços verticais e áreas de lava/perigo.

**Blocagem 3D:**
- Construir uma rede de câmaras e corredores sobrepostos, preservando as rotas superior, intermediária e inferior.
- Criar poços verticais e plataformas de conexão como geometrias separadas.
- Lava e zonas incandescentes devem ser perigos/volumes próprios, com regra de dano independente da colisão sólida.
- Máquinas e elevadores podem ser prefabs; só plataformas de apoio devem colidir com o jogador.
- Identificar claramente os caminhos de retorno e evitar becos sem saída não intencionais.

**Risco de implementação:** mapa denso e multinível. Exige teste de navegação e de câmera por setor antes da decoração.

### Fase 08 — Mission Six: Jungle War 3
Fonte: https://vgmaps.de/maps/view?m=10218

**Leitura da referência:** mapa predominantemente vertical, com superfície de selva no alto e um grande poço/complexo subterrâneo profundo, incluindo passagens estreitas e estruturas internas.

**Blocagem 3D:**
- Modelar como percurso vertical com limites de mundo altos, não como fase horizontal esticada.
- Criar superfície superior, paredes do poço, plataformas intermediárias e câmaras profundas.
- Usar paredes de rocha como volume sólido e cavidades como espaço vazio transitável.
- Criar conexões entre plataformas e trechos de descida/subida que respeitem a escala dos mechs.
- A câmera lateral deve acompanhar a altura sem perder o jogador nem revelar áreas fora do limite do mapa.

**Risco de implementação:** câmera, limites de queda e recuperação após queda são críticos. Não cadastrar como jogável antes de validar a navegação vertical.

### Fase 09 — Mission Seven: Fire 1
Fonte: https://vgmaps.de/maps/view?m=10219

**Leitura da referência:** cidade industrial em chamas, com edifícios altos, solo rochoso e instalações subterrâneas/níveis inferiores.

**Blocagem 3D:**
- Criar rota lateral ao nível do solo, com prédios em volumes de fundo e estruturas próximas selecionadas como obstáculos.
- Incluir trechos subterrâneos e desníveis que aparecem na composição.
- Fogo e fumaça são efeitos/perigos, não blocos sólidos por padrão.
- Edifícios distantes não devem bloquear câmera, tiros ou movimento.
- Criar fachadas e estruturas com materiais próprios e módulos reutilizáveis.

**Risco de implementação:** separar cenário de fundo de geometria jogável para evitar colisões indevidas com fachadas altas.

### Fase 10 — Mission Seven: Fire 2
Fonte: https://vgmaps.de/maps/view?m=10220

**Leitura da referência:** continuação urbana em ambiente devastado, com terreno elevado/rochoso, instalações embutidas, vãos e estruturas sobre áreas inferiores.

**Blocagem 3D:**
- Construir caminho principal com mudanças de altura e segmentos de terreno elevado.
- Criar edifícios e estruturas industriais parcialmente embutidos no terreno.
- Preservar vãos sob plataformas e áreas inferiores como espaços reais.
- Elementos de fogo devem ter volume visual e zonas de perigo configuráveis.
- Manter uma rota contínua identificável entre início e saída.

**Risco de implementação:** não fechar com paredes os espaços inferiores que fazem parte do percurso.

### Fase 11 — Final Mission 1
Fonte: https://vgmaps.de/maps/view?m=10222

**Leitura da referência:** composição muito alta, com um eixo vertical estreito à esquerda e um complexo tecnológico amplo na região inferior/direita, incluindo plataformas, poços e barreiras energéticas.

**Blocagem 3D:**
- Dividir o mapa em setores conectados, preservando a descida vertical e o complexo inferior.
- Criar poço vertical com plataformas e pontos de apoio; não substituir por elevador único sem validar a rota.
- No complexo inferior, construir corredores, salas, barreiras e plataformas sobrepostas.
- Barreiras luminosas devem ser perigos ou bloqueios explícitos, com estado próprio.
- Definir limites de câmera e transição entre os setores antes de colocar inimigos.

**Risco de implementação:** a área é extensa em altura e largura. Necessita câmera que acompanhe os dois eixos sem fazer cortes bruscos.

### Fase 12 — Final Mission 2
Fonte: https://vgmaps.de/maps/view?m=10223

**Leitura da referência:** complexo final com múltiplos níveis, grandes câmaras, estruturas suspensas, plataformas, elevadores/poços e uma sala ampla com elemento central de grande porte.

**Blocagem 3D:**
- Criar setores conectados por corredores e poços verticais.
- Preservar a grande câmara e seu espaço central, com plataforma/arena própria.
- Criar passarelas e estruturas suspensas com colisores separados.
- A sala central deve permitir combate com espaço suficiente para mechs; validar dimensões antes de definir chefe.
- Manter rotas laterais e níveis superiores/inferiores sem transformar o complexo em arena plana.

**Risco de implementação:** a sala central e os corredores adjacentes precisam funcionar tanto para movimentação quanto para combate; testar o volume livre para mechs de diferentes dimensões.

## Pipeline de produção por fase

A sequência obrigatória para cada mapa é:

1. Confirmar leitura do percurso e marcar spawn, saída, rotas, quedas e áreas bloqueadas.
2. Definir bounds e escala a partir de uma unidade de referência comum.
3. Construir graybox 3D de pisos, paredes, plataformas, tetos e poços.
4. Validar colisão e câmera com piloto, mech bípede, aranha e aéreo.
5. Adicionar estruturas destrutíveis apenas onde houver intenção de gameplay e validar bloqueio até a destruição.
6. Aplicar materiais e texturas em relevo, mantendo geometria e colisão independentes.
7. Adicionar prefabs, decoração, iluminação e efeitos.
8. Distribuir atores, checkpoints, recompensa escondida e saída.
9. Executar teste de percurso completo e regressão do Modo Treino.
10. Só então registrar a fase no catálogo oficial da campanha.

## Critérios mínimos de aceite

- O percurso corresponde à topologia da referência e não é um corredor genérico.
- O jogador não atravessa pisos, paredes, tetos ou plataformas sólidas.
- Plataformas não têm bases atravessáveis.
- Geometria destrutível bloqueia passagem e projéteis até ser destruída.
- Elementos de fundo não bloqueiam movimento nem tiros.
- A câmera acompanha áreas horizontais e verticais sem perder o personagem.
- Todos os mechs compatíveis conseguem navegar pelas áreas previstas, respeitando suas diferenças de tamanho e mobilidade.
- A fase pode ser descartada sem deixar meshes, colisores ou atores ativos.
- O Modo Treino continua funcionando de forma independente.
- Não cadastrar como fase disponível enquanto faltar qualquer critério crítico.

## Estado atual

- As 12 páginas e os 12 arquivos originais WebP foram abertos e visualizados a partir do VGMaps.
- A sequência e os nomes das fases estão documentados em `docs/CAMPAIGN_REFERENCE_MAPS.md`.
- Este documento registra a análise de blocagem e os riscos por fase.
- Ainda não foram adicionados arquivos de imagem ao repositório, não há blocagens oficiais completas e nenhuma das 12 fases deve ser considerada jogável.
## Procedimento de calibração — primeira fase (Mission One)

A ferramenta já está acessível pelo menu da campanha em **Ferramenta de calibração dos mapas**. O procedimento abaixo deve ser concluído com a referência oficial carregada; não preencher medidas por estimativa visual.

1. Selecione **01 · Mission One: Rescue On Axis 5** e aguarde a imagem carregar. Registre as dimensões em pixels exibidas pela ferramenta; elas vêm do arquivo de referência.
2. Defina largura e altura de mundo usando uma escala previamente aferida com um elemento de dimensão conhecida no jogo (por exemplo, altura real do piloto/mech em unidades do motor). Registre a origem e o método dessa aferição no pacote/revisão. Não adote números arbitrários só para satisfazer o validador.
3. Defina a profundidade total e marque entrada e saída nos pontos correspondentes ao percurso da referência. As coordenadas devem ficar dentro da imagem.
4. Marque regiões retangulares para pisos, plataformas, paredes, tetos, estruturas, elevadores e perigos. Cada região deve guardar espessura 3D, camada Z e colisão próprias. Divida o percurso em setores; não transforme o mapa inteiro em um único piso.
5. Posicione inimigos e mechs apenas quando suas definições existirem no catálogo do jogo. Para cada ator, use o ID de definição correspondente.
6. Posicione **uma única** peça da campanha e informe seu rewardId real. Não use ator genérico ou recompensa inventada. O exportador/validador rejeita zero ou mais de uma peça.
7. Confira a saída JSON: ela só se torna um pacote completo quando dimensões, profundidade, entrada, saída, geometria colidível e peça única estiverem válidas. Copie o pacote validado e importe-o pelo seletor de JSON para registrar a fase.
8. Após importar, valide no runtime: spawn e saída acessíveis, colisão contínua, profundidade correta, ator de recompensa instanciado uma única vez e ausência de colisões de decoração.

**Critério de aceite da Mission One:** pacote com procedência VGMaps correspondente à referência 1; dimensões aferidas e documentadas; caminho principal e salas/poços representados por geometria 3D colidível; entrada/saída corretas; exatamente uma peça com rewardId existente; importação no registro e teste de navegação sem bloqueios ou quedas involuntárias.

**Estado:** o fluxo de calibração/exportação/importação está implementado, mas a fase ainda não está calibrada. Nenhum valor de escala, coordenada, posição de inimigo ou geometria deve ser considerado aprovado até ser medido e testado.


## Actor spawn clearance

Campaign actor descriptors may include an optional `collisionBounds` object when the actual actor dimensions and origin offset are known:

```json
{
  "collisionBounds": {
    "size": { "width": 1.2, "height": 2.4, "depth": 1.0 },
    "offset": { "x": 0, "y": 1.2, "z": 0 }
  }
}
```

The values above are illustrative schema examples only; they are not calibrated dimensions for any campaign mech, enemy, or pickup. Do not copy them into a real stage without measuring the corresponding runtime prefab.

- `size` defines the actor's axis-aligned clearance volume.
- `offset` moves the clearance-box center relative to the actor's authored position; it defaults to zero.
- Solid geometry overlap is rejected in X, Y, and Z. Exact face contact is allowed so an actor can stand on a platform.
- Non-collidable and decorative geometry is ignored.
- Rotated solid geometry is skipped until the campaign schema has an explicit rotation convention for its collision volumes.
- Actors without `collisionBounds` retain the existing point-only validation. This is deliberate: the schema must not invent dimensions for an enemy, neutral mech, pickup, checkpoint, exit, or rescue target.

The calibration workflow should add measured bounds only after the corresponding runtime prefab is available. The stage remains provisional until every gameplay actor has validated clearance against its actual prefab dimensions.

The runtime actor factory forwards calibrated bounds to visual adapters and stores a copy on the actor and its root metadata. The gameplay adapter uses those dimensions and origin offsets when creating campaign enemy and neutral-mech physics colliders; without calibrated bounds it retains the existing definition-stat fallback. This does not automatically calibrate visual prefab meshes or enemy part hitboxes: those still require prefab-specific verification. If an enemy prefab already supplies a physics root, the gameplay adapter keeps that root, updates its ellipsoid dimensions and ellipsoid offset from the calibrated bounds, merges campaign metadata without discarding prefab metadata, and includes the root in campaign cleanup. Enemy definitions may additionally provide `partCollisionBounds`, keyed by the exact IDs exposed in the spawned actor's `campaignParts`/`parts` collection. Each entry contains measured `size.width/height/depth` and an optional finite XYZ `offset`; the runtime applies these to that part mesh's ellipsoid and ellipsoid offset while preserving prefab metadata. Missing entries keep the prefab's existing part collider; no part dimensions are inferred. For calibrated entries, runtime also creates an invisible pickable child box with the exact configured dimensions and local offset. Projectile raycasts hit this proxy rather than the visual mesh, so calibrated bounds—not render-mesh geometry—define the part hit area. The proxy inherits the part's parent, rotation, and scale, and is disabled when the part is destroyed. These values must be measured against the actual enemy prefab before being used in a playable stage. When a part is destroyed and detached, the runtime uses Babylon's `setParent(null)` path when available so the fragment keeps its world transform; the fallback preserves world position for lightweight adapters. The detached fragment remains a temporary physical object and is disposed by its lifetime/session cleanup. Part HP and destruction remain authoritative through `damageEnemyPart`; destroying a critical part (including `core`) forwards lethal damage to the enemy.

The visual calibration tool now exposes six optional fields under each positioned actor: measured width, height, and depth, plus X/Y/Z origin offsets. Leave all three size fields empty when the prefab has not yet been measured; offsets default to zero when omitted. Once any size field is entered, all three dimensions must be completed with positive finite values before the stage can validate. Incomplete entries are retained in the local draft and intentionally make export validation fail rather than silently reusing stale bounds. Existing actor bounds are restored into the fields and preserved when drafts are saved.
