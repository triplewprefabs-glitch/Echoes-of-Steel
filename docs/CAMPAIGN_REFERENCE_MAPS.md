# Metal Warriors — referências visuais da campanha

Este documento registra as 12 referências visuais fornecidas para orientar a reconstrução dos mapas oficiais da campanha.

## Uso no projeto

- As imagens servem como **referência de composição e layout** para reconstrução de cenários próprios em geometria 3D.
- O jogo mantém a jogabilidade lateral 2.5D: movimento no plano lateral, com profundidade, volume, colisões, plataformas, paredes, tetos, poços e estruturas tridimensionais.
- Não usar a imagem integral como um plano de fundo jogável nem converter o mapa em um corredor horizontal genérico.
- A geometria, colisões, elementos destrutíveis e objetos interativos devem ser definidos como entidades próprias do jogo.
- Os mapas oficiais da campanha não são criados pelo Editor de Mapas multiplayer.
- Preservar a ordem de fases abaixo; a numeração 11 e 12 corresponde aos IDs 10222 e 10223 no VGMaps.

## Créditos e fontes

Mapas de *Metal Warriors* para SNES disponibilizados pelo VGMaps. Criador indicado nas páginas: **Spanettone**. As páginas de origem e os arquivos WebP originais são mantidos como referência externa; este documento não declara titularidade sobre essas imagens.

| Fase | Localização | Página de origem | Download WebP original | Tamanho informado pelo VGMaps |
|---:|---|---|---|---:|
| 01 | Mission One: Rescue On Axis 5 | https://vgmaps.de/maps/view?m=10211 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-one-rescue-on-axis-5-snes-map.webp | 109 KiB |
| 02 | Mission Two: Boarding Party | https://vgmaps.de/maps/view?m=10212 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-two-boarding-party-snes-map.webp | 81 KiB |
| 03 | Mission Three: War On The Rock | https://vgmaps.de/maps/view?m=10213 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-three-war-on-the-rock-snes-map.webp | 141 KiB |
| 04 | Mission Four: Ship Defense | https://vgmaps.de/maps/view?m=10214 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-four-ship-defense-snes-map.webp | 16 KiB |
| 05 | Mission Five: Frontal Assault | https://vgmaps.de/maps/view?m=10215 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-five-frontal-assault-snes-map.webp | 176 KiB |
| 06 | Mission Six: Jungle War 1 | https://vgmaps.de/maps/view?m=10216 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-six-jungle-war-1-snes-map.webp | 386 KiB |
| 07 | Mission Six: Jungle War 2 | https://vgmaps.de/maps/view?m=10217 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-six-jungle-war-2-snes-map.webp | 238 KiB |
| 08 | Mission Six: Jungle War 3 | https://vgmaps.de/maps/view?m=10218 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-six-jungle-war-3-snes-map.webp | 189 KiB |
| 09 | Mission Seven: Fire 1 | https://vgmaps.de/maps/view?m=10219 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-seven-fire-1-snes-map.webp | 215 KiB |
| 10 | Mission Seven: Fire 2 | https://vgmaps.de/maps/view?m=10220 | https://vgmaps.de/files/snes/maps/metal-warriors-mission-seven-fire-2-snes-map.webp | 150 KiB |
| 11 | Final Mission 1 | https://vgmaps.de/maps/view?m=10222 | https://vgmaps.de/files/snes/maps/metal-warriors-final-mission-1-snes-map.webp | 102 KiB |
| 12 | Final Mission 2 | https://vgmaps.de/maps/view?m=10223 | https://vgmaps.de/files/snes/maps/metal-warriors-final-mission-2-snes-map.webp | 100 KiB |

## Catálogo remoto no jogo

Foi adicionado `src/campaign/reference-catalog.js`, carregado pelo `index.html`. Ele registra os 12 links diretos WebP verificados no VGMaps, preserva a ordem das fases e atribui crédito a Spanettone. O catálogo não copia nem hospeda os binários: carrega a imagem sob demanda pelo navegador e obtém `naturalWidth`/`naturalHeight` somente depois do carregamento.

API disponível:

- `MWCampaignReferenceCatalog.list()` — lista as 12 referências.
- `MWCampaignReferenceCatalog.get(1..12)` — consulta uma referência por ordem de campanha.
- `MWCampaignReferenceCatalog.load(index)` — carrega a imagem remota e retorna imagem, dimensões e proporção.
- `MWCampaignReferenceCatalog.loadAndCalibrate(index, { worldWidth, worldHeight, depth })` — carrega a imagem e cria a calibração pixel→mundo usando as dimensões reais recebidas.

Exemplo:

```js
const reference = await MWCampaignReferenceCatalog.load(1);
console.log(reference.width, reference.height, reference.aspectRatio);

const calibrated = await MWCampaignReferenceCatalog.loadAndCalibrate(1, {
  worldWidth: 180,
  worldHeight: 45,
  depth: 0
});
```

O carregamento remoto depende de conexão com VGMaps e pode falhar se o host estiver indisponível ou bloquear a requisição. A imagem é usada para inspeção/referência; não é aplicada como plano de fundo jogável nem usada para extrair pixels por canvas. O cenário continua sendo construído com geometria 3D própria. As dimensões de mundo do exemplo são ilustrativas e não representam escala aprovada da fase.

## Ferramenta de calibração visual

Foi adicionado `src/campaign/reference-calibration-tool.js`, acessível pelo menu **Campanha → Ferramenta de calibração dos mapas**. A ferramenta permite escolher uma das 12 referências, carregar a imagem original, arrastar retângulos sobre regiões e classificar cada seleção como plataforma, parede, teto, estrutura ou hazard.

Cada seleção registra coordenadas e dimensões em pixels da imagem original. Ao informar largura e altura do cenário em unidades de mundo, a ferramenta converte os retângulos usando `MWCampaignReferenceLayout` e gera JSON compatível com `MWCampaignSceneSchema`, incluindo espessura 3D, posição Z da camada, material opcional, colisão e vida de estruturas destrutíveis. Há ações para remover uma região, desfazer a última, limpar seleções e copiar o JSON.

A ferramenta não presume a escala de nenhuma fase: os campos de dimensões do mundo começam vazios e precisam ser definidos após medição. A imagem remota é exibida em canvas, mas não há leitura de pixels nem exportação de textura; o resultado é geometria independente. A exportação completa agora gera o pacote versionado de calibração, incluindo dimensões naturais da imagem, referência VGMaps e crédito, e só permite copiar JSON após validar a fase como jogável pelo schema. O pacote pode ser validado/importado pelo registro da campanha sem alterar o slot oficial.

### Exportação da fase completa

Além dos pontos de entrada e saída, a ferramenta permite posicionar atores clicando na referência: inimigos, mechs abandonados pilotáveis, pickups/recompensas, checkpoints e saídas. Cada marcador recebe ID, tipo, coordenadas em pixels e camada Z; inimigos, mechs e pickups exigem o ID da respectiva definição/recompensa. Os marcadores aparecem numerados e podem ser removidos individualmente. Os atores também são salvos no rascunho local de cada fase. Na exportação completa, suas posições são convertidas para o mundo e validadas pelo schema da campanha; nenhum modelo ou definição é inventado pelo editor.



Além da geometria isolada, a ferramenta agora gera um objeto de fase compatível com `MWCampaignSceneSchema`. Para liberar essa exportação, preencha a profundidade total do cenário e marque na imagem os pontos de entrada e saída usando os botões próprios (ou informe suas coordenadas X/Y em pixels). Os marcadores de entrada e saída aparecem sobre a referência em cores distintas. O conversor usa as mesmas dimensões e escala da geometria, inverte corretamente o eixo Y da imagem para o eixo vertical do mundo e valida se os dois pontos estão dentro da referência. O JSON resultante contém versão, ID, título, índice da referência, limites do cenário, entrada, saída, geometria e uma lista de atores inicialmente vazia. Nenhum valor de spawn/saída é presumido; esses pontos precisam ser medidos na referência antes da exportação.

### Propriedades independentes por região

Cada retângulo marcado captura os valores atuais dos controles no momento do arraste: tipo de geometria, material, bloqueio de passagem, espessura 3D, posição Z e, quando aplicável, vida/destrutibilidade. Assim, uma mesma fase pode combinar pisos, paredes, tetos, plataformas e estruturas destrutíveis com configurações distintas. Alterar os controles afeta apenas as próximas regiões; para mudar uma região já criada, remova-a e marque-a novamente com os novos valores. Os parâmetros específicos de cada região também são preservados no rascunho local.

### Persistência das marcações

As marcações da ferramenta são salvas automaticamente no armazenamento local do navegador, separadas por fase, na chave `metal-warriors.campaign-calibration.v1`. Ao reabrir a ferramenta ou trocar de fase, as regiões e os parâmetros de escala, espessura, camada Z, tipo, material, colisão e destrutibilidade são restaurados. Isso permite trabalhar sem criar ou enviar arquivos auxiliares. A persistência depende de o navegador permitir armazenamento local; se estiver bloqueado ou sem espaço, a ferramenta continua funcionando durante a sessão, mas não consegue garantir restauração após fechar a página.

## Pendências para a implementação

1. Os 12 links diretos para os WebP originais foram identificados e abertos no VGMaps. Ainda falta copiar e versionar os binários no repositório: o ambiente de execução desta etapa não conseguiu resolver o domínio `vgmaps.de` para download direto. Os tamanhos da tabela são os informados nas páginas, não medições locais.
2. Leitura visual inicial e plano de blocagem das 12 fases: concluídos em [CAMPAIGN_BLOCKOUT_PLAN.md](./CAMPAIGN_BLOCKOUT_PLAN.md).
3. Criar as definições oficiais de cenário no schema da campanha, incluindo dimensões, colisões, profundidade, destrutibilidade e pontos de spawn/saída.
4. Validar cada cenário com o gameplay lateral 2.5D e com o Modo Treino preservado e independente.

**Estado:** as 12 referências, o catálogo remoto e a ferramenta visual de calibração estão registrados. Os binários não estão armazenados no repositório. O carregamento depende de conexão com VGMaps; os mapas ainda não foram reconstruídos nem cadastrados como fases jogáveis.

## Pacote de calibração e importação validada

O módulo `src/campaign/calibration-package.js` define o formato versionado `metal-warriors-campaign-calibration` (versão 1). Ele transforma a saída calibrada em um pacote portátil que preserva a procedência da imagem e impede que dados de uma referência sejam importados no slot de outra fase.

Campos obrigatórios do pacote:

- `source`: índice e ID oficiais da referência, página de origem, URL exata, crédito, largura e altura naturais da imagem carregada.
- `calibration`: largura/altura medidas em unidades de mundo, profundidade e origem opcional.
- `stage`: definição completa compatível com `MWCampaignSceneSchema`, com título e índice de referência correspondentes ao catálogo oficial.

A validação verifica o formato/versão, correspondência exata de URL/página/ID/crédito, dimensões positivas da imagem, dimensões do mundo iguais aos limites da fase, identidade do slot e todos os requisitos de fase jogável. Pacotes sem geometria sólida colidível são rejeitados. A importação pelo método `MWCampaignStageRegistry.create().importPackage(package)` registra uma fase nova ou substitui os dados do mesmo slot, sem permitir mudança de identidade.

API:

- `MWCampaignCalibrationPackage.validate(object)` — valida e devolve uma cópia profundamente congelada.
- `MWCampaignCalibrationPackage.parse(jsonText)` — interpreta JSON e valida o pacote.
- `MWCampaignCalibrationPackage.serialize(object)` — serializa somente pacotes válidos.
- `registry.importPackage(object)` — importa a fase validada para o registro da campanha.

Exemplo estrutural (valores ilustrativos; não constituem calibração de nenhuma fase):

```js
const packageData = {
  format: "metal-warriors-campaign-calibration",
  version: 1,
  source: {
    referenceImage: 1,
    referenceId: 10211,
    sourcePage: "https://vgmaps.de/maps/view?m=10211",
    imageUrl: "https://vgmaps.de/files/snes/maps/metal-warriors-mission-one-rescue-on-axis-5-snes-map.webp",
    credit: "Spanettone",
    imageWidth: 2048,
    imageHeight: 512
  },
  calibration: { worldWidth: 100, worldHeight: 30, depth: 0 },
  stage: { /* objeto completo validado por MWCampaignSceneSchema */ }
};
const validated = MWCampaignCalibrationPackage.validate(packageData);
registry.importPackage(validated);
```

Os números do exemplo são apenas demonstrativos. Os pacotes importados são persistidos localmente em `localStorage` sob a chave `metal-warriors.campaign-calibrations.v1` e restaurados pelo registro quando o jogo inicia. Cada importação substitui o pacote persistido do mesmo slot oficial; registros inválidos são ignorados sem impedir a inicialização, e o relatório fica disponível por `MWCampaignStageCatalog`/`getPersistenceReport()`. A interface de calibração também aceita um arquivo JSON exportado anteriormente: o pacote é interpretado, validado novamente e enviado ao registro oficial por `MWImportCampaignCalibrationPackage`. A importação fica bloqueada enquanto o diretor da campanha está ativo, evitando trocar a geometria de uma fase em execução. A ferramenta de calibração continua sendo a fonte de coordenadas: as dimensões naturais precisam vir da imagem efetivamente carregada e a escala de mundo precisa ser medida/definida pelo responsável pela fase. Este módulo não estima geometria a partir da imagem nem promove placeholders a fases jogáveis.
