(function (root) {
  'use strict';

  function render(container, result, actions) {
    if (!container || typeof container.appendChild !== 'function') {
      throw new TypeError('mission result container is required');
    }
    if (!result || !['victory', 'defeat'].includes(result.outcome)) {
      throw new TypeError('mission result outcome must be victory or defeat');
    }
    actions = actions || {};
    var doc = container.ownerDocument || root.document;
    if (!doc || typeof doc.createElement !== 'function') {
      throw new TypeError('mission result screen requires a document');
    }
    while (container.firstChild) container.removeChild(container.firstChild);

    var panel = doc.createElement('section');
    panel.className = 'mw-campaign-result';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'mw-campaign-result-title');
    panel.tabIndex = -1;
    panel.setAttribute('style', 'position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1rem;padding:2rem;background:rgba(5,10,18,.94);color:#f3f6fb;font-family:system-ui,sans-serif;text-align:center;');

    var title = doc.createElement('h2');
    title.id = 'mw-campaign-result-title';
    title.textContent = result.outcome === 'victory' ? 'MISSÃO CONCLUÍDA' : 'MISSÃO FALHOU';
    panel.appendChild(title);

    var subtitle = doc.createElement('p');
    subtitle.textContent = result.outcome === 'victory'
      ? 'A nave aliada sobreviveu a todas as ondas.'
      : 'A nave aliada foi destruída.';
    panel.appendChild(subtitle);

    var stats = doc.createElement('dl');
    function addStat(label, value) {
      var term = doc.createElement('dt');
      term.textContent = label;
      var description = doc.createElement('dd');
      description.textContent = String(value);
      stats.setAttribute('style', 'display:grid;grid-template-columns:auto auto;gap:.65rem 1.5rem;text-align:left;margin:1rem 0 1.5rem;');
      stats.appendChild(term);
      stats.appendChild(description);
    }
    addStat('Ondas concluídas', result.wavesCompleted + ' / ' + result.totalWaves);
    addStat('Inimigos derrotados', result.defeated);
    addStat('Integridade da nave', result.shipHealth + ' / ' + result.maxShipHealth);
    panel.appendChild(stats);

    var buttons = doc.createElement('div');
    buttons.className = 'mw-campaign-result-actions';
    buttons.setAttribute('style', 'display:flex;flex-wrap:wrap;justify-content:center;gap:.75rem;');
    function addAction(label, callback, primary) {
      var button = doc.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.disabled = typeof callback !== 'function';
      button.setAttribute('style', 'padding:.8rem 1.2rem;border:1px solid #718096;border-radius:.4rem;background:' + (primary ? '#b83a32' : '#253246') + ';color:#fff;font:inherit;cursor:pointer;');
      if (primary) button.setAttribute('data-primary', 'true');
      button.addEventListener('click', function () {
        if (typeof callback !== 'function') return;
        callback(result);
      });
      buttons.appendChild(button);
    }
    if (result.outcome === 'victory') addAction('Continuar', actions.onContinue, true);
    addAction('Tentar novamente', actions.onRetry, result.outcome !== 'victory');
    addAction('Voltar à campanha', actions.onReturn, false);
    panel.appendChild(buttons);
    container.appendChild(panel);
    if (typeof panel.focus === 'function') panel.focus();
    return Object.freeze({
      element: panel,
      dispose: function () {
        if (panel.parentNode === container) container.removeChild(panel);
      }
    });
  }

  root.MWCampaignMissionResultScreen = Object.freeze({ render: render });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
