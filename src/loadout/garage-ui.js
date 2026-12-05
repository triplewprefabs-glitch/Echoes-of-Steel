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

  function renderInventory(container, garage, handlers) {
    if (!container || !garage) return;
    handlers = handlers || {};
    var snapshot = garage.getSnapshot();
    var activeSlot = snapshot.activeSlot;
    var activeMech = snapshot.slots[activeSlot];
    var installedAt = Object.create(null);
    snapshot.slots.forEach(function (mech, index) {
      if (!mech) return;
      mech.partInstanceIds.forEach(function (id) { installedAt[id] = index; });
    });
    var slotLabels = {
      body: 'Corpo / chassi',
      head: 'Cabeça',
      rightArm: 'Braço direito',
      leftArm: 'Braço esquerdo',
      drill: 'Broca'
    };
    var bodyLabels = { biped: 'Mech bípede', spider: 'Mech aranha', tank: 'Mech tanque', flyer: 'Mech aéreo' };
    container.textContent = '';
    container.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr);gap:6px;';
    var summary = document.createElement('div');
    summary.style.cssText = 'font-size:10px;color:#cbd5e1;margin-bottom:3px;';
    summary.textContent = snapshot.inventory.parts.length + ' instâncias · Slot ativo: ' + (activeSlot + 1) +
      (activeSlot === 0 ? ' (protegido)' : ' (' + (bodyLabels[activeMech.loadout.bodyType] || activeMech.loadout.bodyType) + ')');
    container.appendChild(summary);
    if (!snapshot.inventory.parts.length) {
      var empty = document.createElement('p');
      empty.textContent = 'Nenhuma peça no inventário.';
      container.appendChild(empty);
      return;
    }
    snapshot.inventory.parts.forEach(function (part) {
      var row = document.createElement('div');
      row.dataset.instanceId = part.instanceId;
      row.dataset.partSlot = part.slot;
      row.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;padding:7px;border:1px solid rgba(148,163,184,.2);border-radius:7px;background:rgba(15,23,42,.5);';
      var info = document.createElement('div');
      info.style.cssText = 'min-width:0;display:flex;align-items:center;gap:8px;';
      var preview = document.createElement('div');
      var previewGlyphs = { body: '⬡', head: '◉', rightArm: '⚡', leftArm: '⚙', drill: '⟳' };
      var previewColors = { body: '#64748b', head: '#38bdf8', rightArm: '#f97316', leftArm: '#a78bfa', drill: '#fbbf24' };
      preview.setAttribute('aria-label', 'Miniatura simbólica: ' + (slotLabels[part.slot] || part.slot));
      preview.title = 'Representação simbólica do tipo de peça';
      preview.textContent = previewGlyphs[part.slot] || '◆';
      preview.style.cssText = 'width:42px;height:42px;flex:0 0 42px;display:grid;place-items:center;border-radius:8px;border:1px solid ' +
        previewColors[part.slot] + ';background:linear-gradient(145deg,rgba(30,41,59,.98),rgba(2,6,23,.95));' +
        'box-shadow:inset 0 0 14px ' + previewColors[part.slot] + '33;color:' + previewColors[part.slot] +
        ';font-size:24px;font-weight:800;text-shadow:0 0 9px ' + previewColors[part.slot] + ';';
      var textBlock = document.createElement('div');
      textBlock.style.cssText = 'min-width:0;';
      var title = document.createElement('div');
      title.style.cssText = 'font-size:10px;font-weight:700;color:#e2e8f0;';
      var modelName = part.model && part.model.name ? part.model.name :
        (part.slot === 'body' ? (bodyLabels[part.definitionId] || part.definitionId) : part.definitionId);
      title.textContent = (slotLabels[part.slot] || part.slot) + ' · ' + modelName;
      var detail = document.createElement('div');
      detail.style.cssText = 'margin-top:3px;font-size:9px;color:#94a3b8;line-height:1.4;';
      var installed = Object.prototype.hasOwnProperty.call(installedAt, part.instanceId);
      var status = part.protectedFromModification || part.protectedFromBet ? '🔒 Peça do mech inicial · protegida' :
        installed ? 'Instalada no slot ' + (installedAt[part.instanceId] + 1) : 'Disponível';
      detail.textContent = status + ' · ' + part.rarity;
      textBlock.appendChild(title);
      textBlock.appendChild(detail);
      info.appendChild(preview);
      info.appendChild(textBlock);
      row.appendChild(info);
      var action = document.createElement('button');
      action.type = 'button';
      action.className = 'btn';
      action.style.cssText = 'padding:4px 7px;font-size:9px;white-space:nowrap;';
      var compatible = activeMech && root.MWLoadouts &&
        root.MWLoadouts.canEquipPart(activeMech.loadout, part).valid;
      var canEquip = activeSlot > 0 && !part.protectedFromModification && !part.protectedFromBet &&
        !installed && part.slot !== 'body' && compatible;
      action.textContent = part.slot === 'body' ? 'Chassi' : (installed ? 'Instalada' : (canEquip ? 'Equipar' : 'Indisponível'));
      action.disabled = !canEquip;
      if (canEquip) action.addEventListener('click', function () {
        if (typeof handlers.onEquip === 'function') handlers.onEquip(part.instanceId);
      });
      row.appendChild(action);
      container.appendChild(row);
    });
    container.dataset.partCount = String(snapshot.inventory.parts.length);
    container.dataset.activeSlot = String(activeSlot);
  }
\n  root.MWGarageUI = Object.freeze({ render: render, renderInventory: renderInventory });
})(typeof window !== 'undefined' ? window : this);
