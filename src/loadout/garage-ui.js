(function (root) {
  'use strict';
  function render(container, garage, handlers) {
    if (!container || !garage) return;
    handlers = handlers || {};
    var snapshot = garage.getSnapshot();
    container.textContent = '';
    container.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;';
    snapshot.slots.forEach(function (slot, index) {
      var card = document.createElement('div');
      var occupied = !!slot;
      var selected = snapshot.activeSlot === index;
      card.style.cssText = 'min-height:82px;padding:8px;border:1px solid ' +
        (index === 0 ? 'rgba(251,191,36,.65)' : selected ? 'rgba(56,189,248,.75)' : 'rgba(148,163,184,.25)') +
        ';border-radius:8px;background:' + (index === 0 ? 'rgba(120,83,20,.14)' : 'rgba(15,23,42,.55)') + ';';
      var heading = document.createElement('div');
      heading.style.cssText = 'display:flex;justify-content:space-between;gap:5px;font-size:11px;font-weight:700;';
      var name = document.createElement('span');
      name.textContent = 'SLOT ' + (index + 1);
      var status = document.createElement('span');
      status.style.color = index === 0 ? '#fbbf24' : selected ? '#7dd3fc' : '#94a3b8';
      status.textContent = index === 0 ? '🔒 INICIAL' : (occupied ? (selected ? 'SELECIONADO' : 'OCUPADO') : 'VAZIO');
      heading.appendChild(name);
      heading.appendChild(status);
      var detail = document.createElement('div');
      detail.style.cssText = 'margin-top:6px;font-size:10px;color:#cbd5e1;line-height:1.4;';
      if (occupied) {
        detail.textContent = slot.loadout.bodyType.toUpperCase() + ' · ' + slot.partInstanceIds.length + ' peças';
      } else {
        detail.textContent = 'Espaço livre para novo mech';
      }
      card.appendChild(heading);
      card.appendChild(detail);
      if (index === 0) {
        var lock = document.createElement('div');
        lock.style.cssText = 'margin-top:4px;font-size:9px;color:#fca5a5;';
        lock.textContent = 'Não editável · Peças proibidas em apostas';
        card.appendChild(lock);
      } else {
        var action = document.createElement('button');
        action.type = 'button';
        action.className = 'btn';
        action.style.cssText = 'margin-top:6px;width:100%;padding:4px 5px;font-size:10px;';
        if (occupied) {
          action.textContent = selected ? 'Selecionado' : 'Selecionar';
          action.disabled = selected;
          action.addEventListener('click', function () {
            if (typeof handlers.onSelect === 'function') handlers.onSelect(index);
          });
        } else {
          action.textContent = 'Criar com montagem atual';
          action.addEventListener('click', function () {
            if (typeof handlers.onCreate === 'function') handlers.onCreate(index);
          });
        }
        card.appendChild(action);
      }
      container.appendChild(card);
    });
    container.dataset.slotCount = String(snapshot.slots.length);
    container.dataset.initialSlotLocked = String(snapshot.slots[0].locked === true);
    container.dataset.activeSlot = String(snapshot.activeSlot);
  }
  root.MWGarageUI = Object.freeze({ render: render });
})(typeof window !== 'undefined' ? window : this);
