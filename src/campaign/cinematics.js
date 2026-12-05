// Cenas cinematográficas da campanha. Os vídeos podem ser substituídos sem alterar a lógica do jogo.
(function initCampaignCinematics() {
  'use strict';

  var SOURCES = {
    intro: './assets/cinematics/campaign-intro.mp4',
    ending: './assets/cinematics/campaign-ending.mp4'
  };
  var overlay = null;
  var video = null;
  var activeScene = null;

  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = 'mw-cinematic-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Cena cinematográfica da campanha');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#000;display:none;align-items:center;justify-content:center;';

    video = document.createElement('video');
    video.id = 'mw-cinematic-video';
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#000;';
    video.addEventListener('ended', close);
    video.addEventListener('error', showMissingVideo);

    var skip = document.createElement('button');
    skip.type = 'button';
    skip.textContent = 'PULAR  »';
    skip.setAttribute('aria-label', 'Pular vídeo');
    skip.style.cssText = 'position:absolute;right:22px;bottom:22px;padding:11px 18px;border:1px solid #94a3b8;border-radius:6px;background:rgba(15,23,42,.88);color:#fff;font:700 13px system-ui;cursor:pointer;';
    skip.addEventListener('click', close);

    overlay.appendChild(video);
    overlay.appendChild(skip);
    document.body.appendChild(overlay);
  }

  function showMissingVideo() {
    if (!overlay || !activeScene) return;
    var message = overlay.querySelector('[data-cinematic-missing]');
    if (!message) {
      message = document.createElement('div');
      message.dataset.cinematicMissing = 'true';
      message.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#cbd5e1;text-align:center;font:14px system-ui;pointer-events:none;';
      overlay.appendChild(message);
    }
    message.textContent = 'Vídeo da campanha ainda não foi adicionado.';
  }

  function close() {
    if (!overlay) return;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    overlay.style.display = 'none';
    var message = overlay.querySelector('[data-cinematic-missing]');
    if (message) message.remove();
    activeScene = null;
    window.dispatchEvent(new CustomEvent('mw:cinematic-closed'));
  }

  function play(scene) {
    if (scene !== 'intro' && scene !== 'ending') return false;
    ensureOverlay();
    activeScene = scene;
    overlay.style.display = 'flex';
    video.src = SOURCES[scene];
    video.currentTime = 0;
    var result = video.play();
    if (result && typeof result.catch === 'function') result.catch(showMissingVideo);
    window.dispatchEvent(new CustomEvent('mw:cinematic-started', { detail: { scene: scene } }));
    return true;
  }

  window.MWCinematics = {
    play: play,
    playIntro: function () { return play('intro'); },
    playEnding: function () { return play('ending'); },
    close: close,
    sources: Object.freeze({ intro: SOURCES.intro, ending: SOURCES.ending })
  };

  window.addEventListener('mw:campaign-start', function () { play('intro'); });
  window.addEventListener('mw:campaign-complete', function () { play('ending'); });
})();
