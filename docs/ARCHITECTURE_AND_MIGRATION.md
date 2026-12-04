# Metal Warriors — Arquitetura e plano de refatoração

## Objetivo

Modularizar o jogo atual preservando o comportamento existente. Esta branch é isolada da versão de referência e não altera `index.html`, `metal_warriors_arena_4_7.html` nem a branch de trabalho anterior.

## Ponto de partida auditado

- Arquivo-base: `metal_warriors_arena_4_8.html`
- Branch-base: `fix/metal-warriors-arena-4-7`
- Blob SHA auditado: `a5546de43daf9bf2c07a6e946714d279dd66d917`
- HTML monolítico: aproximadamente 314 KB e 6.924 linhas.
- Três blocos inline de JavaScript; nenhum import ES Module no estado auditado.
- Aproximadamente 95 declarações de função nomeadas e 907 declarações top-level `const/let/var` (incluindo variáveis locais; portanto, esse número não representa 907 globais).
- Há lógica de Babylon.js, fallback 2D, entrada por teclado/toque, áudio, física, combate, construção procedural de mechs, inimigos, HUD e interface de hangar.
- A contagem de funções e variáveis é uma varredura estática inicial, não um grafo completo de dependências.

## Regra de segurança da refatoração

1. Não reescrever mecânicas durante a extração.
2. Cada extração deve preservar nomes, ordem de inicialização, escopo, dependências e comportamento.
3. Não remover nem renomear IDs do DOM sem uma migração explícita.
4. Manter Babylon.js e o fallback 2D funcionando.
5. Executar verificações estáticas e testes de regressão após cada etapa.
6. Não promover esta branch para `index.html` nem mesclar sem autorização.
7. O HTML monolítico original permanece como referência até a validação da versão modular.

## Funcionalidades planejadas

### Campanha single-player
- Campanha por fases.
- Geração procedural dos trechos intermediários dos mapas.
- Início e final de cada fase construídos com base nas imagens de referência que serão fornecidas.
- Uma peça escondida em cada mapa, com raridade variável e coleta persistente.

### Multiplayer
- Local e online, até 8 jogadores.
- Mata-mata, Team Deathmatch, Capture a Bandeira e Dominação.
- Terminais de Dominação só podem ser ativados por pilotos fora dos mechs.
- Mapas criados no Editor de Mapas.
- Apostas opcionais: antes da partida cada jogador escolhe se aceita apostar. A aposta é de uma única peça por jogador: corpo, cabeça, braço direito, braço esquerdo ou broca. Se ambos aceitarem, o vencedor recebe exatamente a peça apostada pelo adversário, preservando modelo, pintura, Canvas, atributos, raridade e identidade. Sem consentimento mútuo não há aposta.
- Transferências, inventário e resultado de aposta devem ser validados pelo servidor online para impedir duplicação ou perda por desconexão.

### Inventário e montagem de mechs
- Um mech inicial gerado aleatoriamente, com peças comuns.
- Sete slots de mechs completos no total: um inicial e seis slots adicionais.
- Oficina de montagem com lista visual/imagens das peças.
- Peças obtidas em campanha ou apostas.
- Cada peça é um objeto independente, com identificador, modelo, raridade, atributos e personalização próprios.
- Corpo, cabeça e ambos os braços são intercambiáveis entre mechs.
- Broca é exclusiva de mechs aéreos.
- Mechs aéreos não podem equipar braço esquerdo.
- Validação de compatibilidade ao equipar, salvar, carregar, importar e receber peças.

### Editor de Mapas
- Mapas construídos com objetos 3D, plataformas, paredes, obstáculos e elementos interativos.
- Texturas Canvas derivadas das imagens de referência das fases.
- Biblioteca de Prefabs prontos compostos por múltiplas formas 3D.
- Agrupar/desagrupar, criar, salvar e reutilizar Prefabs próprios.
- Salvar, carregar e editar mapas.

### Paintshop
- Desenho Canvas livre ou com múltiplos tamanhos de grade.
- Fixar desenhos em locais específicos de peças/mechs.
- Transformar, posicionar e dimensionar desenhos.
- Salvar pinturas junto da peça, preservando os dados originais ao trocar ou transferir peças.

### Opções
- Controles/remapeamento, áudio, gráficos, resolução/tela cheia, desempenho e preferências de interface.

## Arquitetura-alvo inicial

```text
index.html
src/
  core/          engine, estado, inicialização, input, câmera, áudio
  gameplay/      campanha, modos, progressão e regras de partida
  physics/       colisões, plataformas, movimento e projéteis
  mechs/         construção, peças, compatibilidade, animação, dano e inventário
  weapons/       armas, ataques corpo a corpo, projéteis e efeitos
  enemies/       IA e unidades inimigas
  world/         arena, mapas, geração procedural e coleta
  editors/       editor de mapas, prefabs, Paintshop e texturas Canvas
  multiplayer/   lobby, sincronização, partidas e apostas
  ui/            HUD, menus, garagem e opções
tests/
  smoke/         carregamento, inicialização e verificações de regressão
docs/
  ARCHITECTURE_AND_MIGRATION.md
```

A estrutura final será ajustada ao grafo real de dependências. Não criar módulos artificiais só para preencher pastas.

## Plano de migração incremental

### Fase 0 — Auditoria (em andamento)
- Congelar a referência 4.8.
- Inventariar scripts, IDs DOM, funções, variáveis compartilhadas, eventos, ciclo de renderização e inicialização.
- Identificar dependências e ordem de carregamento.
- Registrar riscos e pontos de teste.

### Fase 1 — Proteção contra regressões
- Criar verificações de sintaxe para os scripts extraídos.
- Criar smoke tests para inicialização Babylon.js e fallback 2D.
- Registrar verificações de controles, HUD, colisões, armas, montagem de unidades e troca de fase.
- Definir uma rotina de comparação com a versão monolítica.

### Fase 2 — Extração sem mudança funcional
- Introduzir o carregador ES Module e preservar os recursos externos.
- Extrair primeiro componentes de baixo acoplamento.
- Definir interfaces explícitas para estado compartilhado e dependências.
- Migrar em pequenos commits, com validação após cada extração.

### Fase 3 — Sistemas novos
- Implementar inventário/garagem e compatibilidade.
- Implementar campanha e geração procedural com pontos de início/final guiados por referência.
- Implementar Editor de Mapas, Prefabs e Paintshop.
- Implementar multiplayer local e, depois, online autoritativo.
- Implementar apostas de peças e transferências seguras.

### Fase 4 — Integração e estabilização
- Testes integrados, desempenho, persistência e compatibilidade de dados.
- Só depois avaliar promoção para a página principal.

## Riscos e decisões técnicas

- ES Modules exigem servir o projeto por HTTP(S); abrir o HTML diretamente via `file://` pode bloquear imports.
- A separação de arquivos, sozinha, não evita regressões: interfaces e testes são obrigatórios.
- Multiplayer online para oito jogadores requer servidor autoritativo e persistência segura; não deve confiar no estado enviado pelo cliente.
- Imagens das fases ainda serão fornecidas; a geração procedural não deve inventar os cenários fixos de início/final antes dessas referências.
- A especificação de raridades proposta inicialmente é Comum, Incomum, Rara, Épica e Lendária, sujeita a ajuste.

## Próxima ação técnica

Concluir inventário de dependências e pontos de entrada da versão 4.8 antes de mover funções. A primeira extração só deve acontecer quando houver uma fronteira de módulo verificável e um teste de regressão correspondente.
