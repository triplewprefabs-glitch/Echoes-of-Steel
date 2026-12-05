# Plano de regressão manual — Metal Warriors

## Resultado da verificação estática inicial

Baseline: `metal_warriors_arena_4_8.html`  
Blob SHA: `a5546de43daf9bf2c07a6e946714d279dd66d917`

- 18/18 verificações de presença passaram.
- 3 tags `<script>` abertas e 3 fechadas.
- 49 IDs HTML encontrados; 49 únicos.
- Nenhum ID duplicado encontrado.
- Esta verificação foi feita sobre o conteúdo do arquivo, sem executar o jogo em navegador.

O script reproduzível está em `tests/static-regression.mjs` e pode ser executado com:

```bash
node tests/static-regression.mjs metal_warriors_arena_4_8.html
```

## Checklist de comportamento — executar no navegador

Marcar cada item somente depois de testar na versão original e repetir após cada extração modular.

### Inicialização e renderização
- [ ] Babylon.js inicia sem erro.
- [ ] Arena 3D é construída e renderizada.
- [ ] Se Babylon.js falhar, o fallback 2D é iniciado.
- [ ] Redimensionar a janela mantém canvas e câmera utilizáveis.
- [ ] Alternar tela cheia não interrompe o loop.

### Controles
- [ ] Teclado responde a movimento, salto, mira e disparo.
- [ ] Eventos de soltar tecla não deixam comandos presos.
- [ ] Controles de toque e joystick virtual respondem.
- [ ] Botões de segurar disparam enquanto pressionados e param ao soltar.

### Movimento e física
- [ ] Movimento no solo funciona nos dois sentidos.
- [ ] Salto e jetpack funcionam conforme os controles existentes.
- [ ] Plataformas têm colisão sólida.
- [ ] Paredes e tetos não repelem indevidamente o mech aranha.
- [ ] Aderência e desprendimento do mech aranha funcionam.
- [ ] Câmera acompanha o jogador sem saltos.

### Mechs e combate
- [ ] Modelos procedurais são construídos sem partes ausentes.
- [ ] Animações de caminhada e mira funcionam.
- [ ] Arma direita e esquerda miram corretamente.
- [ ] Projéteis saem da posição visual das armas.
- [ ] Disparos, ataques corpo a corpo e efeitos não geram erros.
- [ ] Dano altera HP e estado visual.
- [ ] Ejeção do piloto e retorno ao mech funcionam.
- [ ] Escudos e habilidades especiais continuam funcionando.

### Fases, inimigos e interface
- [ ] Troca/reinício de fase funciona.
- [ ] Inimigos aparecem e podem ser derrotados.
- [ ] HUD acompanha HP, arma, fase e estado do mech.
- [ ] Hangar abre, fecha e mantém seleções.
- [ ] Mensagens e diagnóstico não bloqueiam a tela.

## Regra de aprovação de cada extração

1. Executar a verificação estática.
2. Abrir a build no navegador e executar os itens relacionados ao módulo alterado.
3. Executar novamente o checklist de inicialização, controles e renderização.
4. Comparar com o comportamento da versão monolítica.
5. Se qualquer teste falhar, reverter apenas a extração mais recente antes de continuar.

## Limitação atual

Ainda não há automação de navegador integrada ao repositório. Os itens acima são manuais; não devem ser reportados como aprovados até serem executados. A etapa seguinte deve preparar uma forma reproduzível de executar a build por HTTP e automatizar smoke tests, antes de mover sistemas que alteram o ciclo de jogo.
