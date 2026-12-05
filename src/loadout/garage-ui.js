(function (root) {
  'use strict';
  function render(container, garage) {
    if (!container || !garage) return;
    var snapshot = garage.getSnapshot();
    container.textContent = '';
    container.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;';
    snapshot.slots.forEach(function (slot, index) {
      var card = document.createElement('div');
      var occupied = !!slot;
      card.style.cssText = 'min-height:66px;padding:8px;border:1px solid ' + (index === 0 ? 'rgba(251,191,36,.65)' : 'rgba(148,163,184,.25)') + ';border-radius:8px;background:' + (index === 0 ? 'rgba(120,83,20,.14)' : 'rgba(15,23,42,.55)') + ';';
      var heading = document.createElement('div');
      heading.style.cssText = 'display:flex;justify-content:space-between;gap:5px;font-size:11px;font-weight:700;';
      var name = document.createElement('span');
      name.textContent = 'SLOT ' + (index + 1);
      var status = document.createElement('span');
      status.style.color = index === 0 ? '#fbbf24' : '#94a3b8';
      status.textContent = index === 0 ? '🔒 INICIAL' : (occupied ? 'OCUPADO' : 'VAZIO');
      heading.appendChild(name);
      heading.appendChild(status);
      var detail = document.createElement('div');
      detail.style.cssText = 'margin-top:6px;font-size:10px;color:#cbd5e1;line-height:1.4;';
      if (index === 0) {
        var loadout = slot.loadout;
        detail.textContent = loadout.bodyType.toUpperCase() + ' · ' + slot.partInstanceIds.length + ' peças · COMUM';
        var lock = document.createElement('div');
        lock.style.cssText = 'margin-top:4px;font-size:9px;color:#fca5a5;';
        lock.textContent = 'Não editável · Peças proibidas em apostas';
        card.appendChild(heading);
        card.appendChild(detail);
        card.appendChild(lock);
      } else {
        detail.textContent = 'Espaço reservado para um mech futuro';
        card.appendChild(heading);
        card.appendChild(detail);
      }
      container.appendChild(card);
    });
    container.dataset.slotCount = String(snapshot.slots.length);
    container.dataset.initialSlotLocked = String(snapshot.slots[0].locked === true);
  }
  root.MWGarageUI = Object.freeze({ render: render });
})(typeof window !== 'undefined' ? window : this);
