(function loadBabylonWithFastFallback() {
      var SOURCES = [
        'https://cdn.babylonjs.com/babylon.js',
        'https://unpkg.com/babylonjs@7.32.0/babylon.js'
      ];
      var idx = 0;
      var finished = false;

      function finishWithBabylon() {
        if (finished) return;
        finished = true;
        window.dispatchEvent(new Event('engine-start-babylon'));
      }

      function finishWith2D(reason) {
        if (finished) return;
        finished = true;
        window.__RECORD_ERROR__('Renderizador', reason + ' — Modo 2D ativado automaticamente.');
        window.dispatchEvent(new Event('engine-start-2d'));
      }

      var hardTimeout = setTimeout(function () {
        if (window.BABYLON && typeof window.BABYLON.Engine === 'function') {
          finishWithBabylon();
        } else {
          finishWith2D('Tempo limite de rede ao carregar Babylon.js');
        }
      }, 3200);

      function trySource() {
        if (finished) return;
        if (window.BABYLON && typeof window.BABYLON.Engine === 'function') {
          clearTimeout(hardTimeout);
          finishWithBabylon();
          return;
        }
        if (idx >= SOURCES.length) {
          clearTimeout(hardTimeout);
          finishWith2D('CDNs do Babylon.js inacessíveis ou bloqueados');
          return;
        }
        var s = document.createElement('script');
        s.src = SOURCES[idx++];
        s.async = true;
        s.onload = function () {
          if (window.BABYLON && typeof window.BABYLON.Engine === 'function') {
            clearTimeout(hardTimeout);
            finishWithBabylon();
          } else {
            trySource();
          }
        };
        s.onerror = trySource;
        document.head.appendChild(s);
      }

      trySource();
    })();
