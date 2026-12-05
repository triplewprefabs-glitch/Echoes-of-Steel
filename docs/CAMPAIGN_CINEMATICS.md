# Vídeos cinematográficos da campanha

Coloque os dois arquivos de vídeo nestes caminhos (MP4/H.264 recomendado para compatibilidade):

- `assets/cinematics/campaign-intro.mp4` — abertura, exibida no evento `mw:campaign-start`.
- `assets/cinematics/campaign-ending.mp4` — encerramento, exibido no evento `mw:campaign-complete`.

O módulo `src/campaign/cinematics.js` expõe `window.MWCinematics.playIntro()`, `playEnding()` e `close()`. Também escuta os eventos de campanha acima. As funções de campanha devem disparar esses eventos no início efetivo da primeira missão e após a conclusão da última fase, respectivamente; não devem dispará-los ao apenas abrir o menu.

Os vídeos ainda precisam ser fornecidos e adicionados ao repositório. Enquanto não existirem, a camada informa que o vídeo está ausente e permite pular/fechar. O módulo não bloqueia o carregamento do jogo.
