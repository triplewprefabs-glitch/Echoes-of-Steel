# Metal Warriors — análise visual e blocagem dos 12 mapas

Este documento transforma a leitura das referências VGMaps em requisitos de blocagem para os mapas oficiais. É um documento de planejamento visual; **não contém coordenadas de gameplay medidas, dimensões finais, nem fases jogáveis**.

## Convenções de reconstrução

- O eixo X acompanha a progressão lateral; Y representa altura; Z representa profundidade/camadas.
- A imagem é referência de composição, não textura de fundo jogável.
- Reconstruir pisos, plataformas, paredes, tetos, poços, passagens e estruturas como geometria própria.
- Separar colisão estrutural de decoração. Rocha, vigas, paredes e pisos que fecham o caminho precisam de colisores; folhagem, fumaça, luzes e detalhes não devem bloquear o jogador.
- Elementos destrutíveis têm identidade e vida próprias; ao serem destruídos, removem apenas a colisão correspondente.
- O movimento permanece lateral 2.5D. Profundidade serve para volume e camadas, não para exploração livre em 3D.
- Percursos podem ter múltiplas alturas. Mapas verticais não serão reduzidos a corredores horizontais.
- Spawn, saída, inimigos, mechs neutros e recompensas serão validados por gameplay; marcadores visuais não bastam para inferir regras.
- O Editor de Mapas permanece exclusivo do multiplayer.

## Inventário de blocagem por fase

### 01 — Mission One: Rescue On Axis 5
Fonte: https://vgmaps.de/maps/view?m=10211

**Leitura visual:** mapa predominantemente horizontal, com grande estrutura industrial interna. Há sequência longa de salas e corredores, plataformas em alturas diferentes, áreas técnicas inferiores, maquinário elevado e uma região mais ampla à direita.

**Blocos necessários:** corredor principal segmentado; plataformas e passarelas superiores com vãos; salas técnicas inferiores e poços; paredes, vigas, portas e maquinário volumétrico; painéis decorativos sem colisão.

**Risco:** não preencher todos os vazios com piso sólido; recortes inferiores e superiores fazem parte do percurso.

### 02 — Mission Two: Boarding Party
Fonte: https://vgmaps.de/maps/view?m=10212

**Leitura visual:** interior de nave com grande volume azul de fundo, percurso lateral longo e conjunto central de máquinas repetidas. O trajeto tem plataformas e mudanças de nível, com extremidade direita estreita.

**Blocos necessários:** casco/interior como camada de fundo volumétrica; piso e passarelas em trechos; conjuntos de máquinas centrais independentes; paredes, portas e nichos; colisores separados para máquinas sólidas e detalhes decorativos.

**Risco:** preservar a leitura de corredor interno; não converter as fileiras de máquinas em uma única parede contínua.

### 03 — Mission Three: War On The Rock
Fonte: https://vgmaps.de/maps/view?m=10213

**Leitura visual:** composição horizontal com grande trecho escuro/rochoso à esquerda e complexo industrial/rochoso concentrado à direita. Há estruturas suspensas, suportes verticais, salas e zonas com elementos luminosos.

**Blocos necessários:** massa rochosa e cavernas com recortes; passarelas e suportes; complexo industrial modular integrado à rocha; salas e corredores em alturas distintas; luzes e efeitos não colidíveis, salvo hazards explícitos.

**Risco:** área escura não deve ser preenchida automaticamente como piso; validar limites navegáveis antes de fechar colisões.

### 04 — Mission Four: Ship Defense
Fonte: https://vgmaps.de/maps/view?m=10214

**Leitura visual:** uma nave de grande porte domina a imagem, com casco longo, volumes sobre o convés, torres/equipamentos e silhuetas de armamento. A superfície navegável acompanha o topo e partes do casco.

**Blocos necessários:** casco como conjunto de módulos 3D; convés principal e plataformas superiores/inferiores; torres e equipamentos com colisão conforme função; volumes laterais e propulsores; recortes do perfil para evitar colisão invisível excessiva.

**Risco:** distinguir silhueta visual do casco da superfície caminhável. A nave não pode virar um piso plano contínuo.

### 05 — Mission Five: Frontal Assault
Fonte: https://vgmaps.de/maps/view?m=10215

**Leitura visual:** ambiente nevado com terreno rochoso, montanhas ao fundo, instalações militares e base de grande porte. Combina travessia exterior, pontes/passarelas e setores industriais.

**Blocos necessários:** terreno rochoso em segmentos; plataformas e pontes exteriores; edifícios militares com interiores e níveis; montanhas/neve como relevo visual de fundo; paredes e estruturas da base com colisão e destrutibilidade configuráveis.

**Risco:** separar montanhas de fundo das paredes rochosas que realmente bloqueiam o jogador.

### 06 — Mission Six: Jungle War 1
Fonte: https://vgmaps.de/maps/view?m=10216

**Leitura visual:** percurso horizontal em selva, com vegetação densa, terreno irregular, instalações e plataformas industriais parcialmente integradas à paisagem.

**Blocos necessários:** terreno natural irregular; plataformas metálicas e passarelas; bunkers/instalações embutidos no terreno; árvores, arbustos e folhagem em camadas decorativas; cavernas e recortes do solo.

**Risco:** folhagem não pode criar colisões acidentais; terreno e estruturas precisam de colisores separados.

### 07 — Mission Six: Jungle War 2
Fonte: https://vgmaps.de/maps/view?m=10217

**Leitura visual:** complexo subterrâneo/industrial dentro de rocha, com grandes poços verticais, plataformas em vários níveis, salas técnicas, estruturas laranja e áreas luminosas que podem representar perigos ambientais.

**Blocos necessários:** paredes de rocha e câmaras subterrâneas; poços verticais; passarelas, plataformas móveis/elevadores a confirmar; máquinas e salas independentes; zonas de hazard separadas da geometria sólida.

**Risco:** exige navegação vertical real. Não usar um único piso inferior nem paredes contínuas que fechem os poços.

### 08 — Mission Six: Jungle War 3
Fonte: https://vgmaps.de/maps/view?m=10218

**Leitura visual:** mapa predominantemente vertical, com superfície de selva no topo e longa estrutura subterrânea/industrial descendo por um grande poço. Há recortes de rocha, plataformas intermediárias, estruturas laterais e câmaras profundas.

**Blocos necessários:** terreno superior com vegetação e bordas rochosas; poço vertical principal com paredes e plataformas internas; passarelas e câmaras laterais; estruturas industriais encaixadas na rocha; limites de queda e apoios claramente definidos.

**Risco:** câmera acompanha variação vertical sem abandonar a apresentação lateral 2.5D.

### 09 — Mission Seven: Fire 1
Fonte: https://vgmaps.de/maps/view?m=10219

**Leitura visual:** cidade em chamas com skyline de edifícios altos, terreno rochoso inferior e estruturas urbanas/industriais ao longo do percurso. Há uma área central rebaixada/vertical.

**Blocos necessários:** rua/solo irregular; edifícios com volumes e alturas variadas; passarelas e estruturas urbanas; recorte vertical central e acessos inferiores; fogo e fumaça como efeitos; destroços sólidos com colisão própria.

**Risco:** prédios do skyline são composição de fundo; apenas volumes conectados ao caminho devem bloquear o jogador.

### 10 — Mission Seven: Fire 2
Fonte: https://vgmaps.de/maps/view?m=10220

**Leitura visual:** continuação urbana em ambiente de incêndio, com terreno elevado/rochoso, edifícios danificados, passarelas, estruturas suspensas e grandes formas orgânicas em setores do mapa.

**Blocos necessários:** terreno em aclives e desníveis; edifícios danificados e plataformas de ligação; passagens superiores e inferiores; estruturas de fundo separadas dos elementos de combate; hazards e entidades móveis implementados como atores.

**Risco:** não presumir que todas as formas grandes são cenário sólido; classificar cada uma como geometria, ator ou efeito após validação.

### 11 — Final Mission 1
Fonte: https://vgmaps.de/maps/view?m=10222

**Leitura visual:** composição extensa, com poço vertical alto à esquerda e grande conjunto industrial/labiríntico na região inferior e à direita. Há salas, colunas, plataformas, barreiras e corredores em níveis distintos.

**Blocos necessários:** eixo vertical à esquerda; complexo industrial em múltiplas alturas; salas e corredores conectados por plataformas e poços; elevadores/colunas e barreiras modulares; superfícies perigosas como hazards separados.

**Risco:** combina deslocamento vertical e horizontal; precisa de câmera com limites e transições de enquadramento, sem teletransportes entre setores.

### 12 — Final Mission 2
Fonte: https://vgmaps.de/maps/view?m=10223

**Leitura visual:** grande labirinto industrial, com setores densos à esquerda e área aberta/arena à direita, além de estruturas elevadas, plataformas, poços e grande câmara inferior.

**Blocos necessários:** labirinto de salas e corredores; plataformas, colunas e passagens elevadas; grande câmara/arena com limites próprios; superfícies de combate e volumes de fundo separados; área de encontro final configurável por atores/eventos, sem fixar comportamento de chefe nesta etapa.

**Risco:** preservar a diferença entre setor labiríntico e arena aberta; não reduzir a fase a corredor único.

## Ordem técnica de produção

1. Carregar a referência correspondente pelo catálogo remoto e registrar as dimensões naturais obtidas pelo navegador; cópia local é opcional e pode ser adicionada depois.
2. Definir escala pixel→unidade de mundo e origem por fase, sem assumir mesma orientação ou proporção.
3. Medir e registrar regiões estruturais da referência em coordenadas de imagem; não preencher lacunas com estimativas apresentadas como medidas.
4. Construir graybox estrutural: pisos, plataformas, paredes, tetos, poços e passagens; validar colisões com piloto e mechs.
5. Adicionar profundidade e relevo: rocha, casco, edifícios, máquinas e camadas de fundo.
6. Aplicar materiais e decoração não colidível.
7. Classificar destrutíveis, hazards, portas, elevadores, checkpoints, inimigos, mechs neutros e recompensas.
8. Percorrer cada fase e testar quedas, tetos, paredes, transições verticais e destruição localizada.
9. Registrar no catálogo oficial somente após construção e validação.

## Limites desta análise

As descrições são leitura de composição das imagens VGMaps. Não definem coordenadas exatas, medidas do motor, spawn/saída, posição de inimigos, sequência de eventos, vida de estruturas ou regras de progressão. Esses dados exigem medição e validação dedicadas. As imagens podem ser carregadas pelo catálogo remoto; cópias locais continuam opcionais. O catálogo registra as fontes externas e não substitui a medição manual das regiões navegáveis.

## Ferramenta de calibração pixel→mundo

Foi adicionado `src/campaign/reference-layout.js`, exposto como `window.MWCampaignReferenceLayout` e carregado pelo `index.html`.

A ferramenta recebe dimensões reais da imagem e dimensões de mundo escolhidas para a fase. Converte coordenadas de pixel (origem no canto superior esquerdo) para coordenadas do mundo (Y positivo para cima), e converte retângulos medidos em caixas 3D com centro, largura, altura, profundidade, tipo, colisão, material e destrutibilidade.

Exemplo de uso no console de desenvolvimento, apenas como demonstração da API:

```js
const calibration = MWCampaignReferenceLayout.createCalibration({
  imageWidth: 1600,
  imageHeight: 900,
  worldWidth: 160,
  worldHeight: 90,
  depth: 0
});

const floor = calibration.rectangle({
  id: "floor-a",
  x: 0, y: 820, width: 600, height: 80,
  kind: "platform",
  worldDepth: 8,
  materialId: "industrial-floor"
});
```

Os números do exemplo são ilustrativos, não medições de nenhuma fase. Cada fase deverá usar as dimensões efetivas do arquivo de referência e uma escala de mundo definida após medição. A calibração permite escalas X/Y independentes para não distorcer a proporção da referência.

O schema agora aceita rotação XYZ opcional em elementos de geometria e o construtor Babylon aplica essa rotação. Isso habilita rampas e peças inclinadas representadas por caixas rotacionadas; superfícies curvas ou malhas irregulares exigirão um passo posterior de geometria dedicada.

## Ferramenta visual de marcação

A ferramenta `MWCampaignCalibrationTool` está integrada ao menu de Campanha. Ela exibe a referência remota em sua resolução natural e permite marcar regiões com arraste, mantendo as coordenadas em pixels originais mesmo quando a imagem é reduzida visualmente na tela. As regiões podem ser convertidas em caixas 3D por meio da calibração pixel→mundo e exportadas como JSON de geometria.

A exportação exige dimensões de mundo preenchidas manualmente. Não há escala padrão inventada. Estruturas destrutíveis exigem colisão habilitada e vida positiva. A ferramenta não lê a textura por canvas nem cria fundos 2D; apenas usa a imagem como guia visual para posicionar geometria real.

**Como abrir:** menu principal → **Campanha** → **Ferramenta de calibração dos mapas**.

### Exportação validada da fase

A ferramenta também permite marcar inimigos, mechs abandonados pilotáveis, pickups, checkpoints e saídas diretamente na imagem. Os atores ficam numerados, podem ser removidos individualmente e são persistidos por fase. Inimigos, mechs e pickups exigem IDs de definições existentes; a ferramenta não cria modelos, IA, loadouts nem recompensas fictícias. No JSON final, as posições em pixels são convertidas para coordenadas de mundo e validadas pelo schema. O registro definitivo da fase continua sendo uma etapa explícita após revisar o JSON.



A ferramenta monta o formato completo de cena da campanha a partir das marcações, usando o schema de fase já existente. O operador informa a profundidade total e posiciona os pontos de entrada/saída clicando na própria referência (também pode digitar X/Y em pixels); os marcadores coloridos ficam visíveis sobre a imagem. Ambos são convertidos para coordenadas do mundo e verificados contra os limites da imagem. A exportação inclui bounds, spawn, exit e geometria calibrada. A lista de atores começa vazia e poderá receber inimigos, mechs neutros e pickups quando as posições e definições forem calibradas. O exportador não cria um mapa jogável no catálogo automaticamente: o JSON ainda deve ser revisado e registrado explicitamente.

### Propriedades independentes por região

Cada seleção captura suas próprias propriedades no momento do arraste: tipo (plataforma, parede, teto, estrutura ou perigo), material, colisão, espessura 3D, posição Z e vida quando destrutível. Assim, regiões diferentes do mesmo mapa podem ter funções e materiais distintos. Os controles passam a valer para a próxima seleção; para alterar uma região já marcada, remova e desenhe novamente. A conversão valida espessura, posição Z e a regra de que uma estrutura destrutível deve bloquear passagem.

### Rascunhos persistentes por fase

A ferramenta salva automaticamente as regiões marcadas e os parâmetros de calibração no armazenamento local do navegador, usando uma chave própria e separando os dados por índice de fase. Ao reabrir a ferramenta ou retornar a uma fase, as marcações são restauradas. Assim, a calibração pode ser feita em várias sessões sem criar arquivos locais nem alterar o slot/garagem do jogador. Os dados continuam sendo rascunhos de edição: ainda precisam de revisão antes de integrar a geometria ao catálogo jogável.

**Estado:** infraestrutura de conversão, rotação e marcação visual implementada; nenhum mapa foi gerado a partir de coordenadas fictícias. O carregamento remoto das referências está disponível, mas as regiões da fase 1 ainda precisam ser medidas e exportadas com a ferramenta antes da primeira blocagem.
