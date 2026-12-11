(function (root) {
  'use strict';

  function pixelRectFromDrag(start, end, imageWidth, imageHeight) {
    if (!start || !end) throw new TypeError('Drag start and end are required');
    [start.x, start.y, end.x, end.y, imageWidth, imageHeight].forEach(function (value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Drag coordinates and image dimensions must be finite');
    });
    if (imageWidth <= 0 || imageHeight <= 0) throw new RangeError('Image dimensions must be positive');
    var left = Math.max(0, Math.min(imageWidth, Math.min(start.x, end.x)));
    var top = Math.max(0, Math.min(imageHeight, Math.min(start.y, end.y)));
    var right = Math.max(0, Math.min(imageWidth, Math.max(start.x, end.x)));
    var bottom = Math.max(0, Math.min(imageHeight, Math.max(start.y, end.y)));
    if (right - left < 1 || bottom - top < 1) throw new RangeError('Select an area at least one pixel wide and high');
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function createActorCollisionBounds(size, offset) {
    size = size || {};
    offset = offset || {};
    var keys = ['width', 'height', 'depth'];
    var values = {};
    var provided = keys.filter(function (key) { return size[key] != null && String(size[key]).trim() !== ''; });
    if (!provided.length) return null;
    if (provided.length !== keys.length) throw new RangeError('Actor collision size requires width, height and depth');
    keys.forEach(function (key) {
      var value = Number(size[key]);
      if (!Number.isFinite(value) || value <= 0) throw new RangeError('Actor collision ' + key + ' must be positive and finite');
      values[key] = value;
    });
    var resultOffset = {};
    ['x', 'y', 'z'].forEach(function (key) {
      var raw = offset[key] == null || String(offset[key]).trim() === '' ? 0 : Number(offset[key]);
      if (!Number.isFinite(raw)) throw new RangeError('Actor collision offset ' + key + ' must be finite');
      resultOffset[key] = raw;
    });
    return { size: values, offset: resultOffset };
  }

  function createRegionSelection(rect, settings) {
    if (!rect || !settings) throw new TypeError('Region rectangle and settings are required');
    var kinds = ['platform', 'wall', 'ceiling', 'structure', 'hazard', 'elevator'];
    var kind = settings.kind || 'platform';
    var worldDepth = Number(settings.worldDepth);
    var depth = Number(settings.depth == null ? 0 : settings.depth);
    var collidable = settings.collidable !== false;
    if (kinds.indexOf(kind) === -1) throw new TypeError('Region kind is invalid');
    if (!Number.isFinite(worldDepth) || worldDepth <= 0) throw new RangeError('Region thickness must be positive and finite');
    if (!Number.isFinite(depth)) throw new TypeError('Region layer Z must be finite');
    if (settings.destructible && !collidable) throw new Error('Destructible structures must block passage');
    var result = {
      x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      kind: kind,
      materialId: typeof settings.materialId === 'string' ? settings.materialId.trim() : '',
      collidable: collidable,
      worldDepth: worldDepth,
      depth: depth
    };
    if (settings.destructible) {
      var maxHealth = Number(settings.maxHealth);
      if (!Number.isFinite(maxHealth) || maxHealth <= 0) throw new RangeError('Destructible health must be positive and finite');
      result.destructible = { maxHealth: maxHealth };
    }
    if (kind === 'elevator') {
      var travelY = Number(settings.travelY);
      var speed = Number(settings.speed);
      if (!Number.isFinite(travelY) || travelY <= 0 || !Number.isFinite(speed) || speed <= 0) {
        throw new RangeError('Elevator travelY and speed must be positive and finite');
      }
      result.elevator = { travelY: travelY, speed: speed };
      result.collidable = true;
    }
    return result;
  }

  function createDraftStore(storage, storageKey) {
    storageKey = storageKey || 'metal-warriors.campaign-calibration.v1';
    function validRect(rect) {
      return !!rect && ['x', 'y', 'width', 'height'].every(function (key) {
        return Number.isFinite(rect[key]);
      }) && rect.x >= 0 && rect.y >= 0 && rect.width >= 1 && rect.height >= 1;
    }
    function normalizeDraft(draft) {
      if (!draft || typeof draft !== 'object' || draft.version !== 1 ||
          !Number.isInteger(draft.stageIndex) || draft.stageIndex < 1 || draft.stageIndex > 12 ||
          !Array.isArray(draft.selections) || !draft.selections.every(validRect)) return null;
      return JSON.parse(JSON.stringify(draft));
    }
    function readAll() {
      if (!storage || typeof storage.getItem !== 'function') return { version: 1, stages: {} };
      try {
        var raw = storage.getItem(storageKey);
        if (!raw) return { version: 1, stages: {} };
        var parsed = JSON.parse(raw);
        if (!parsed || parsed.version !== 1 || !parsed.stages || typeof parsed.stages !== 'object') {
          return { version: 1, stages: {} };
        }
        return parsed;
      } catch (_) { return { version: 1, stages: {} }; }
    }
    function save(draft) {
      var normalized = normalizeDraft(draft);
      if (!normalized || !storage || typeof storage.setItem !== 'function') return false;
      var all = readAll();
      all.stages[String(normalized.stageIndex)] = normalized;
      try { storage.setItem(storageKey, JSON.stringify(all)); return true; }
      catch (_) { return false; }
    }
    function load(stageIndex) {
      var all = readAll();
      return normalizeDraft(all.stages[String(stageIndex)]);
    }
    function clear(stageIndex) {
      if (!storage || typeof storage.setItem !== 'function') return false;
      var all = readAll();
      delete all.stages[String(stageIndex)];
      try { storage.setItem(storageKey, JSON.stringify(all)); return true; }
      catch (_) { return false; }
    }
    return Object.freeze({ save: save, load: load, clear: clear, key: storageKey });
  }

  function create(options) {
    options = options || {};
    var doc = options.document || root.document;
    var catalog = options.catalog || root.MWCampaignReferenceCatalog;
    var layout = options.layout || root.MWCampaignReferenceLayout;
    var storage = options.storage || null;
    if (!storage) { try { storage = root.localStorage || null; } catch (_) { storage = null; } }
    var draftStore = options.draftStore || createDraftStore(storage, options.storageKey);
    if (!doc || !catalog || !layout) throw new Error('Document, reference catalog and layout calibration are required');
    var panel = null, activeImage = null, selections = [], canvas = null, context = null;
    var dragStart = null, dragEnd = null, status = null, listNode = null, actorListNode = null, output = null;
    var worldWidth = null, worldHeight = null, layerDepth = null, worldDepth = null, kind = null, materialId = null;
    var collidable = null, destructible = null, health = null, elevatorTravelY = null, elevatorSpeed = null, currentIndex = 1;
    var stageId = null, stageTitle = null, stageDepth = null;
    var spawnX = null, spawnY = null, exitX = null, exitY = null, markerMode = null;
    var actors = [], actorKind = null, actorDefinition = null, actorZ = null, actorPilotable = null;

    function el(tag, text) { var node = doc.createElement(tag); if (text != null) node.textContent = text; return node; }
    function styled(node, css) { node.style.cssText = css; return node; }
    function setStatus(message, error) { status.textContent = message; status.style.color = error ? '#fca5a5' : '#cbd5e1'; }
    function dimensionsReady() { return Number(worldWidth.value) > 0 && Number(worldHeight.value) > 0; }
    function imagePoint(event) {
      var bounds = canvas.getBoundingClientRect();
      return { x: (event.clientX - bounds.left) * activeImage.width / bounds.width,
        y: (event.clientY - bounds.top) * activeImage.height / bounds.height };
    }
    function draw() {
      if (!activeImage || !canvas || !context) return;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(activeImage.image, 0, 0, canvas.width, canvas.height);
      selections.forEach(function (rect, index) {
        context.save(); context.strokeStyle = '#22d3ee'; context.lineWidth = Math.max(2, canvas.width / 1200);
        context.fillStyle = 'rgba(34,211,238,.16)'; context.fillRect(rect.x, rect.y, rect.width, rect.height);
        context.strokeRect(rect.x, rect.y, rect.width, rect.height);
        context.fillStyle = '#083344'; context.fillRect(rect.x, rect.y, Math.max(24, canvas.width / 45), Math.max(20, canvas.height / 25));
        context.fillStyle = '#ecfeff'; context.font = 'bold ' + Math.max(12, canvas.width / 90) + 'px sans-serif';
        context.fillText(String(index + 1), rect.x + 5, rect.y + Math.max(15, canvas.height / 55)); context.restore();
      });
      function drawMarker(xValue, yValue, color, label) {
        if (xValue == null || yValue == null || xValue === '' || yValue === '') return;
        var x = Number(xValue), y = Number(yValue);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        context.save(); context.strokeStyle = color; context.fillStyle = color;
        context.lineWidth = Math.max(3, canvas.width / 700);
        context.beginPath(); context.arc(x, y, Math.max(7, canvas.width / 100), 0, Math.PI * 2); context.fill();
        context.beginPath(); context.moveTo(x - 14, y); context.lineTo(x + 14, y);
        context.moveTo(x, y - 14); context.lineTo(x, y + 14); context.stroke();
        context.font = 'bold ' + Math.max(14, canvas.width / 75) + 'px sans-serif';
        context.fillText(label, x + 12, y - 12); context.restore();
      }
      drawMarker(spawnX && spawnX.value, spawnY && spawnY.value, '#22c55e', 'ENTRADA');
      drawMarker(exitX && exitX.value, exitY && exitY.value, '#f97316', 'SAÍDA');
      actors.forEach(function (actor, index) {
        var x = Number(actor.pixel.x), y = Number(actor.pixel.y);
        context.save(); context.fillStyle = actor.kind === 'enemy' ? '#ef4444' :
          actor.kind === 'neutral-mech' ? '#a78bfa' : actor.kind === 'pickup' ? '#facc15' : '#38bdf8';
        context.beginPath(); context.arc(x, y, Math.max(7, canvas.width / 110), 0, Math.PI * 2); context.fill();
        context.fillStyle = '#020617'; context.font = 'bold ' + Math.max(11, canvas.width / 100) + 'px sans-serif';
        context.fillText(String(index + 1), x - 4, y + 4); context.restore();
      });
      if (dragStart && dragEnd) {
        context.save(); context.strokeStyle = '#facc15'; context.lineWidth = Math.max(2, canvas.width / 1200);
        context.setLineDash([8, 5]);
        context.strokeRect(Math.min(dragStart.x, dragEnd.x), Math.min(dragStart.y, dragEnd.y),
          Math.abs(dragEnd.x - dragStart.x), Math.abs(dragEnd.y - dragStart.y)); context.restore();
      }
    }
    function saveDraft() {
      if (!worldWidth || !worldHeight || !worldDepth || !layerDepth) return false;
      return draftStore.save({
        version: 1,
        stageIndex: currentIndex,
        imageWidth: activeImage ? activeImage.width : null,
        imageHeight: activeImage ? activeImage.height : null,
        worldWidth: worldWidth.value,
        worldHeight: worldHeight.value,
        worldDepth: worldDepth.value,
        layerDepth: layerDepth.value,
        kind: kind.value,
        materialId: materialId.value,
        collidable: collidable.checked,
        destructible: destructible.checked,
        health: health.value,
        elevatorTravelY: elevatorTravelY ? elevatorTravelY.value : '4',
        elevatorSpeed: elevatorSpeed ? elevatorSpeed.value : '1.5',
        stageId: stageId ? stageId.value : '',
        stageTitle: stageTitle ? stageTitle.value : '',
        stageDepth: stageDepth ? stageDepth.value : '',
        spawnX: spawnX ? spawnX.value : '', spawnY: spawnY ? spawnY.value : '',
        exitX: exitX ? exitX.value : '', exitY: exitY ? exitY.value : '',
        selections: selections,
        actors: actors
      });
    }
    function restoreDraft(stageIndex) {
      var draft = draftStore.load(stageIndex);
      if (!draft) return false;
      actors = Array.isArray(draft.actors) ? draft.actors.map(function (actor) {
        return JSON.parse(JSON.stringify(actor));
      }) : [];
      selections = draft.selections.map(function (rect) {
        var restored = Object.assign({}, rect);
        if (!restored.kind) restored.kind = draft.kind || 'platform';
        if (restored.worldDepth == null) restored.worldDepth = Number(draft.worldDepth) || 1;
        if (restored.depth == null) restored.depth = Number(draft.layerDepth) || 0;
        if (restored.collidable == null) restored.collidable = draft.collidable !== false;
        if (restored.materialId == null) restored.materialId = draft.materialId || '';
        if (restored.destructible == null && draft.destructible === true) {
          restored.destructible = { maxHealth: Number(draft.health) || 100 };
        }
        return restored;
      });
      worldWidth.value = draft.worldWidth == null ? '' : draft.worldWidth;
      worldHeight.value = draft.worldHeight == null ? '' : draft.worldHeight;
      worldDepth.value = draft.worldDepth == null ? '1' : draft.worldDepth;
      layerDepth.value = draft.layerDepth == null ? '0' : draft.layerDepth;
      kind.value = draft.kind || 'platform';
      materialId.value = draft.materialId || '';
      collidable.checked = draft.collidable !== false;
      destructible.checked = draft.destructible === true;
      health.value = draft.health == null ? '100' : draft.health;
      if (elevatorTravelY) elevatorTravelY.value = draft.elevatorTravelY == null ? '4' : draft.elevatorTravelY;
      if (elevatorSpeed) elevatorSpeed.value = draft.elevatorSpeed == null ? '1.5' : draft.elevatorSpeed;
      if (stageId) stageId.value = draft.stageId || ('campaign-stage-' + String(stageIndex).padStart(2, '0'));
      if (stageTitle) stageTitle.value = draft.stageTitle || catalog.get(stageIndex).title;
      if (stageDepth) stageDepth.value = draft.stageDepth == null ? '' : draft.stageDepth;
      if (spawnX) spawnX.value = draft.spawnX == null ? '' : draft.spawnX;
      if (spawnY) spawnY.value = draft.spawnY == null ? '' : draft.spawnY;
      if (exitX) exitX.value = draft.exitX == null ? '' : draft.exitX;
      if (exitY) exitY.value = draft.exitY == null ? '' : draft.exitY;
      refreshList();
      refreshActorList();
      updateOutput();
      return true;
    }
    function refreshActorList() {
      if (!actorListNode) return;
      actorListNode.textContent = '';
      if (!actors.length) { actorListNode.appendChild(el('p', 'Nenhum ator marcado ainda.')); return; }
      actors.forEach(function (actor, index) {
        var row = styled(el('div'), 'display:flex;flex-direction:column;gap:6px;padding:8px 0;border-bottom:1px solid #334155;');
        var heading = styled(el('div'), 'display:flex;align-items:center;justify-content:space-between;gap:8px;');
        heading.appendChild(el('span', (index + 1) + '. ' + actor.kind + ' · ' +
          (actor.enemyDefinitionId || actor.mechDefinitionId || actor.rewardId || actor.id) +
          ' · x:' + actor.pixel.x + ' y:' + actor.pixel.y + ' px'));
        var remove = el('button', 'Remover'); remove.type = 'button'; remove.className = 'btn';
        remove.addEventListener('click', function () {
          actors.splice(index, 1); refreshActorList(); draw(); updateOutput(); saveDraft();
        });
        heading.appendChild(remove); row.appendChild(heading);
        var boundsTitle = el('small', 'Colisão do ator (unidades de mundo; deixe o tamanho vazio até medir)');
        boundsTitle.style.color = '#cbd5e1'; row.appendChild(boundsTitle);
        var boundsGrid = styled(el('div'), 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;');
        var fields = {};
        [['width','Largura'],['height','Altura'],['depth','Profundidade'],['offsetX','Offset X'],['offsetY','Offset Y'],['offsetZ','Offset Z']].forEach(function (entry) {
          var label = styled(el('label'), 'display:flex;flex-direction:column;gap:2px;font-size:10px;color:#cbd5e1;');
          label.appendChild(el('span', entry[1]));
          var inputNode = el('input'); inputNode.type = 'number'; inputNode.step = 'any';
          inputNode.placeholder = entry[0].indexOf('offset') === 0 ? '0' : 'Medir';
          inputNode.style.cssText = 'width:100%;min-width:0;box-sizing:border-box;background:#020617;color:#e2e8f0;border:1px solid #475569;border-radius:5px;padding:5px;';
          var existing = actor.collisionBounds || {};
          var existingValue = entry[0].indexOf('offset') === 0
            ? (existing.offset || {})[entry[0].slice(6).toLowerCase()]
            : (existing.size || {})[entry[0]];
          inputNode.value = existingValue == null ? '' : String(existingValue);
          fields[entry[0]] = inputNode;
          inputNode.addEventListener('change', function () {
            try {
              var bounds = createActorCollisionBounds(
                {width:fields.width.value,height:fields.height.value,depth:fields.depth.value},
                {x:fields.offsetX.value,y:fields.offsetY.value,z:fields.offsetZ.value}
              );
              if (bounds) actor.collisionBounds = bounds;
              else delete actor.collisionBounds;
              updateOutput(); saveDraft();
              setStatus(bounds ? 'Bounds de colisão do ator atualizados.' : 'Bounds opcionais removidos; ator sem dimensões calibradas.');
            } catch (error) {
              actor.collisionBounds = {
                size: { width: fields.width.value, height: fields.height.value, depth: fields.depth.value },
                offset: { x: fields.offsetX.value, y: fields.offsetY.value, z: fields.offsetZ.value }
              };
              setStatus(error.message, true); updateOutput(); saveDraft();
            }
          });
          label.appendChild(inputNode); boundsGrid.appendChild(label);
        });
        row.appendChild(boundsGrid); actorListNode.appendChild(row);
      });
    }
    function refreshList() {
      listNode.textContent = '';
      if (!selections.length) { listNode.appendChild(el('p', 'Nenhuma região marcada ainda.')); return; }
      selections.forEach(function (rect, index) {
        var row = styled(el('div'), 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid #334155;');
        var detail = (rect.kind || 'platform') + (rect.destructible ? ' · destrutível' : '') +
          (rect.collidable === false ? ' · sem colisão' : '');
        row.appendChild(el('span', (index + 1) + '. ' + detail + ' · x:' + Math.round(rect.x) + ' y:' + Math.round(rect.y) +
          ' · ' + Math.round(rect.width) + '×' + Math.round(rect.height) + ' px'));
        var remove = el('button', 'Remover'); remove.type = 'button'; remove.className = 'btn';
        remove.addEventListener('click', function () { selections.splice(index, 1); refreshList(); draw(); updateOutput(); saveDraft(); });
        row.appendChild(remove); listNode.appendChild(row);
      });
    }
    function buildGeometry() {
      if (!activeImage) throw new Error('Carregue uma referência antes de exportar');
      if (!dimensionsReady()) throw new Error('Informe largura e altura do cenário em unidades de mundo');
      var width = Number(worldWidth.value), height = Number(worldHeight.value);
      if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
        throw new RangeError('World width and height must be positive finite numbers');
      }
      var calibration = layout.createCalibration({ imageWidth: activeImage.width, imageHeight: activeImage.height,
        worldWidth: width, worldHeight: height, depth: 0 });
      return calibration.geometry(selections.map(function (rect, index) {
        var pieceDepth = Number(rect.worldDepth == null ? worldDepth.value : rect.worldDepth);
        var layerZ = Number(rect.depth == null ? layerDepth.value : rect.depth);
        var blocksPassage = rect.collidable == null ? collidable.checked : rect.collidable;
        var destructibleConfig = rect.destructible === true
          ? { maxHealth: Number(rect.maxHealth == null ? health.value : rect.maxHealth) }
          : rect.destructible;
        if (!Number.isFinite(pieceDepth) || pieceDepth <= 0) throw new RangeError('Region ' + (index + 1) + ': 3D thickness must be positive and finite');
        if (!Number.isFinite(layerZ)) throw new RangeError('Region ' + (index + 1) + ': layer Z must be finite');
        if (destructibleConfig && !blocksPassage) throw new Error('Region ' + (index + 1) + ': destructible structures must block passage');
        if (destructibleConfig && (!Number.isFinite(Number(destructibleConfig.maxHealth)) || Number(destructibleConfig.maxHealth) <= 0)) {
          throw new RangeError('Region ' + (index + 1) + ': destructible health must be positive and finite');
        }
        var item = { id: 'stage-' + String(currentIndex).padStart(2, '0') + '-region-' + String(index + 1).padStart(2, '0'),
          x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          worldDepth: pieceDepth, depth: layerZ,
          kind: rect.kind || kind.value, collidable: blocksPassage };
        var regionMaterial = rect.materialId == null ? materialId.value.trim() : String(rect.materialId).trim();
        if (regionMaterial) item.materialId = regionMaterial;
        if (destructibleConfig) item.destructible = { maxHealth: Number(destructibleConfig.maxHealth) };
        return item;
      }));
    }
    function buildStage() {
      if (!activeImage) throw new Error('Carregue uma referência antes de exportar');
      if (!dimensionsReady()) throw new Error('Informe a largura e a altura do cenário');
      var required = [stageDepth, spawnX, spawnY, exitX, exitY];
      if (required.some(function (node) { return !node || node.value.trim() === ''; })) {
        throw new Error('Informe profundidade do cenário e coordenadas em pixels da entrada e da saída');
      }
      return root.MWCampaignStageExport.createStage({
        id: stageId.value,
        title: stageTitle.value,
        referenceImage: currentIndex,
        imageWidth: activeImage.width,
        imageHeight: activeImage.height,
        worldWidth: Number(worldWidth.value),
        worldHeight: Number(worldHeight.value),
        boundsDepth: Number(stageDepth.value),
        spawnPixel: { x: Number(spawnX.value), y: Number(spawnY.value) },
        exitPixel: { x: Number(exitX.value), y: Number(exitY.value) },
        spawnZ: 0,
        exitZ: 0,
        selections: selections,
        actors: actors
      });
    }
    function buildPackage() {
      if (!activeImage) throw new Error('Carregue uma referência antes de exportar');
      if (!root.MWCampaignCalibrationPackage || typeof root.MWCampaignCalibrationPackage.validate !== 'function') {
        throw new Error('Validador de pacote de calibração indisponível');
      }
      var reference = catalog.get(currentIndex);
      var stage = buildStage();
      return root.MWCampaignCalibrationPackage.validate({
        format: root.MWCampaignCalibrationPackage.format,
        version: root.MWCampaignCalibrationPackage.version,
        source: {
          referenceImage: currentIndex,
          referenceId: reference.id,
          sourcePage: reference.sourcePage,
          imageUrl: reference.url,
          credit: reference.credit,
          imageWidth: activeImage.width,
          imageHeight: activeImage.height
        },
        calibration: {
          worldWidth: Number(worldWidth.value),
          worldHeight: Number(worldHeight.value),
          depth: 0
        },
        stage: stage
      });
    }
    function updateOutput() {
      var completeStageInputs = stageDepth && stageDepth.value.trim() && spawnX && spawnX.value.trim() &&
        spawnY.value.trim() && exitX && exitX.value.trim() && dimensionsReady();
      if (!selections.length && !actors.length && !completeStageInputs) {
        output.value = '[]'; saveDraft(); return;
      }
      if (!dimensionsReady()) {
        output.value = JSON.stringify({ regions: selections, actors: actors }, null, 2); saveDraft(); return;
      }
      try {
        if (stageDepth && stageDepth.value.trim() && spawnX && spawnX.value.trim() &&
            spawnY.value.trim() && exitX.value.trim() && exitY.value.trim()) {
          output.value = JSON.stringify(buildPackage(), null, 2);
        } else {
          output.value = JSON.stringify({ geometry: buildGeometry(), actors: actors }, null, 2);
        }
      } catch (error) { output.value = error.message; }
      saveDraft();
    }
    function loadReference(index) {
      if (activeImage) saveDraft();
      currentIndex = index; selections = []; actors = []; activeImage = null; dragStart = null; dragEnd = null; markerMode = null;
      context.clearRect(0, 0, canvas.width, canvas.height); refreshList(); output.value = '[]';
      setStatus('Carregando imagem de referência ' + index + '…');
      catalog.load(index).then(function (loaded) {
        if (currentIndex !== index) return;
        activeImage = loaded; canvas.width = loaded.width; canvas.height = loaded.height;
        canvas.style.width = '100%'; canvas.style.height = 'auto';
        var restored = restoreDraft(index);
        if (!restored) {
          stageId.value = 'campaign-stage-' + String(index).padStart(2, '0');
          stageTitle.value = loaded.reference.title;
          worldWidth.value = ''; worldHeight.value = '';
          stageDepth.value = '';
          spawnX.value = ''; spawnY.value = ''; exitX.value = ''; exitY.value = '';
        }
        draw();
        setStatus(loaded.reference.title + ' · ' + loaded.width + ' × ' + loaded.height + ' px · ' + loaded.reference.credit + ' / VGMaps' +
          (restored ? ' · marcações restauradas' : ' · nova calibração'));
      }).catch(function (error) { if (currentIndex === index) setStatus(error.message + '. Verifique a conexão com VGMaps.', true); });
    }
    function close() { if (panel && panel.parentNode) panel.parentNode.removeChild(panel); }

    function open() {
      if (panel && panel.parentNode) return panel;
      panel = styled(el('div'), 'position:fixed;z-index:10060;inset:0;background:rgba(2,6,23,.94);display:flex;align-items:center;justify-content:center;padding:12px;');
      panel.id = 'mw-campaign-calibration-tool';
      var card = styled(el('div'), 'width:min(1180px,98vw);height:min(94vh,980px);overflow:auto;background:#0f172a;border:1px solid #475569;border-radius:14px;padding:16px;color:#e2e8f0;box-shadow:0 20px 70px #000b;');
      var header = styled(el('div'), 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;');
      header.appendChild(el('strong', 'CALIBRAÇÃO VISUAL · REFERÊNCIAS DA CAMPANHA'));
      var closeButton = el('button', 'Fechar'); closeButton.className = 'btn'; closeButton.type = 'button';
      closeButton.addEventListener('click', close); header.appendChild(closeButton); card.appendChild(header);
      card.appendChild(styled(el('p', 'Defina as propriedades padrão e arraste sobre a imagem para marcar uma região. Cada nova região guarda seu próprio tipo, material, colisão, espessura, camada Z e configuração de destruição; alterar os controles não modifica regiões já marcadas.'), 'color:#cbd5e1;line-height:1.45;'));

      var controls = styled(el('div'), 'display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:10px 0;');
      function field(labelText, inputNode) {
        var wrap = styled(el('label'), 'display:flex;flex-direction:column;gap:4px;font-size:12px;color:#cbd5e1;');
        wrap.appendChild(el('span', labelText)); wrap.appendChild(inputNode); controls.appendChild(wrap); return inputNode;
      }
      function input(type, value) {
        var node = el('input'); node.type = type; if (value != null) node.value = value;
        node.style.cssText = 'width:100%;box-sizing:border-box;background:#020617;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:8px;';
        node.addEventListener('input', updateOutput); node.addEventListener('change', updateOutput); return node;
      }
      var stageSelect = el('select');
      stageSelect.style.cssText = 'width:100%;background:#020617;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:8px;';
      catalog.list().forEach(function (entry) {
        var option = el('option', String(entry.index).padStart(2, '0') + ' · ' + entry.title);
        option.value = String(entry.index); stageSelect.appendChild(option);
      });
      field('Mapa de referência', stageSelect);
      worldWidth = field('Largura do cenário (mundo)', input('number', '')); worldWidth.min = '0.001'; worldWidth.step = 'any'; worldWidth.placeholder = 'Definir após medir';
      worldHeight = field('Altura do cenário (mundo)', input('number', '')); worldHeight.min = '0.001'; worldHeight.step = 'any'; worldHeight.placeholder = 'Definir após medir';
      worldDepth = field('Espessura 3D da peça', input('number', '1')); worldDepth.min = '0.001'; worldDepth.step = 'any';
      layerDepth = field('Posição Z da camada', input('number', '0')); layerDepth.step = 'any';
      kind = field('Tipo de geometria', el('select'));
      ['platform', 'wall', 'ceiling', 'structure', 'hazard', 'elevator'].forEach(function (value) {
        var option = el('option', value); option.value = value; kind.appendChild(option);
      });
      kind.style.cssText = 'width:100%;background:#020617;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:8px;';
      materialId = field('Material (ID opcional)', input('text', ''));
      collidable = field('Bloqueia passagem', input('checkbox')); collidable.checked = true;
      destructible = field('Destrutível', input('checkbox')); destructible.checked = false;
      health = field('Vida da estrutura', input('number', '100')); health.min = '1'; health.step = 'any';
      elevatorTravelY = field('Curso do elevador (m)', input('number', '4')); elevatorTravelY.min = '0.001'; elevatorTravelY.step = 'any';
      elevatorSpeed = field('Velocidade do elevador (m/s)', input('number', '1.5')); elevatorSpeed.min = '0.001'; elevatorSpeed.step = 'any';
      stageId = field('ID da fase', input('text', 'campaign-stage-01'));
      stageTitle = field('Título da fase', input('text', catalog.get(1).title));
      stageDepth = field('Profundidade total do cenário', input('number', '')); stageDepth.min = '0.001'; stageDepth.step = 'any';
      spawnX = field('Entrada X (pixels)', input('number', '')); spawnX.min = '0'; spawnX.step = 'any';
      spawnY = field('Entrada Y (pixels)', input('number', '')); spawnY.min = '0'; spawnY.step = 'any';
      exitX = field('Saída X (pixels)', input('number', '')); exitX.min = '0'; exitX.step = 'any';
      exitY = field('Saída Y (pixels)', input('number', '')); exitY.min = '0'; exitY.step = 'any';
      actorKind = field('Tipo de ator', el('select'));
      ['enemy', 'neutral-mech', 'pickup', 'checkpoint', 'exit'].forEach(function (value) {
        var option = el('option', value); option.value = value; actorKind.appendChild(option);
      });
      actorKind.style.cssText = 'width:100%;background:#020617;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:8px;';
      actorDefinition = field('ID da definição (inimigo/mech/recompensa)', input('text', ''));
      actorZ = field('Camada Z do ator', input('number', '0')); actorZ.step = 'any';
      card.appendChild(controls);

      var statusRow = styled(el('div'), 'display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;');
      status = styled(el('p', 'Escolha uma fase para carregar a imagem.'), 'font-size:13px;color:#cbd5e1;');
      statusRow.appendChild(status); card.appendChild(statusRow);
      var workspace = styled(el('div'), 'display:grid;grid-template-columns:minmax(0,2fr) minmax(240px,1fr);gap:12px;align-items:start;');
      var imageWrap = styled(el('div'), 'overflow:auto;background:#020617;border:1px solid #334155;border-radius:8px;padding:8px;');
      canvas = el('canvas'); canvas.style.cssText = 'display:block;max-width:100%;height:auto;cursor:crosshair;touch-action:none;';
      context = canvas.getContext('2d');
      canvas.addEventListener('pointerdown', function (event) {
        if (!activeImage) return;
        var point = imagePoint(event);
        if (markerMode) {
          var px = Math.max(0, Math.min(activeImage.width, point.x));
          var py = Math.max(0, Math.min(activeImage.height, point.y));
          if (markerMode === 'spawn') {
            spawnX.value = String(Math.round(px)); spawnY.value = String(Math.round(py));
          } else if (markerMode === 'exit') {
            exitX.value = String(Math.round(px)); exitY.value = String(Math.round(py));
          } else if (markerMode === 'actor') {
            var kindValue = actorKind.value;
            var definition = actorDefinition.value.trim();
            if ((kindValue === 'enemy' || kindValue === 'neutral-mech' || kindValue === 'pickup') && !definition) {
              setStatus('Informe o ID da definição do inimigo, mech ou recompensa antes de posicionar.', true);
              return;
            }
            var actorNumber = actors.length + 1;
            var actorId = 'stage-' + String(currentIndex).padStart(2, '0') + '-actor-' + String(actorNumber).padStart(2, '0');
            while (actors.some(function (existing) { return existing.id === actorId; })) {
              actorNumber += 1;
              actorId = 'stage-' + String(currentIndex).padStart(2, '0') + '-actor-' + String(actorNumber).padStart(2, '0');
            }
            var descriptor = {
              id: actorId,
              kind: kindValue,
              pixel: { x: Math.round(px), y: Math.round(py) },
              z: Number(actorZ.value || 0)
            };
            if (kindValue === 'enemy') descriptor.enemyDefinitionId = definition;
            if (kindValue === 'neutral-mech') { descriptor.mechDefinitionId = definition; descriptor.pilotable = true; }
            if (kindValue === 'pickup') descriptor.rewardId = definition;
            actors.push(descriptor);
            refreshActorList();
          }
          var label = markerMode === 'spawn' ? 'Entrada' : markerMode === 'exit' ? 'Saída' : 'Ator';
          markerMode = null; updateOutput(); saveDraft(); draw();
          setStatus(label + ' marcado em X ' + Math.round(px) + ', Y ' + Math.round(py) + ' pixels.');
          return;
        }
        canvas.setPointerCapture(event.pointerId); dragStart = point; dragEnd = dragStart; draw();
      });
      canvas.addEventListener('pointermove', function (event) { if (dragStart) { dragEnd = imagePoint(event); draw(); } });
      canvas.addEventListener('pointerup', function (event) {
        if (!dragStart || !activeImage) return; dragEnd = imagePoint(event);
        try {
          var selected = pixelRectFromDrag(dragStart, dragEnd, activeImage.width, activeImage.height);
          selected = createRegionSelection(selected, {
            kind: kind.value, materialId: materialId.value, collidable: collidable.checked,
            worldDepth: worldDepth.value, depth: layerDepth.value,
            destructible: destructible.checked, maxHealth: health.value,
            travelY: elevatorTravelY.value, speed: elevatorSpeed.value
          });
          selections.push(selected); refreshList(); updateOutput(); saveDraft();
        } catch (error) { setStatus(error.message, true); }
        dragStart = null; dragEnd = null; draw();
      });
      imageWrap.appendChild(canvas); workspace.appendChild(imageWrap);
      var side = styled(el('div'), 'min-width:0;'); side.appendChild(el('strong', 'Regiões marcadas'));
      listNode = styled(el('div'), 'margin:6px 0 12px;max-height:180px;overflow:auto;'); side.appendChild(listNode);
      side.appendChild(el('strong', 'Atores posicionados'));
      actorListNode = styled(el('div'), 'margin:6px 0 12px;max-height:180px;overflow:auto;'); side.appendChild(actorListNode);
      var actions = styled(el('div'), 'display:flex;gap:8px;flex-wrap:wrap;margin:8px 0;');
      var undo = el('button', 'Desfazer última'); undo.className = 'btn'; undo.type = 'button';
      undo.addEventListener('click', function () { selections.pop(); refreshList(); draw(); updateOutput(); saveDraft(); });
      var clear = el('button', 'Limpar regiões e atores'); clear.className = 'btn'; clear.type = 'button';
      clear.addEventListener('click', function () {
        selections = []; actors = []; refreshList(); refreshActorList(); draw(); updateOutput(); saveDraft();
      });
      var markSpawn = el('button', 'Marcar entrada no mapa'); markSpawn.className = 'btn'; markSpawn.type = 'button';
      markSpawn.addEventListener('click', function () {
        markerMode = 'spawn'; setStatus('Clique na imagem para posicionar a entrada do jogador.');
      });
      var markExit = el('button', 'Marcar saída no mapa'); markExit.className = 'btn'; markExit.type = 'button';
      markExit.addEventListener('click', function () {
        markerMode = 'exit'; setStatus('Clique na imagem para posicionar a saída da fase.');
      });
      var markActor = el('button', 'Posicionar ator no mapa'); markActor.className = 'btn'; markActor.type = 'button';
      markActor.addEventListener('click', function () {
        markerMode = 'actor';
        setStatus('Clique na referência para posicionar: ' + actorKind.value + '.');
      });
      actions.appendChild(undo); actions.appendChild(clear); actions.appendChild(markSpawn);
      actions.appendChild(markExit); actions.appendChild(markActor); side.appendChild(actions);
      side.appendChild(el('strong', 'Pacote de calibração validado (JSON)'));
      output = styled(el('textarea'), 'width:100%;min-height:240px;box-sizing:border-box;background:#020617;color:#a7f3d0;border:1px solid #475569;border-radius:6px;padding:8px;font:11px monospace;');
      output.readOnly = true; output.value = '[]'; side.appendChild(output);
      var copy = el('button', 'Copiar pacote de calibração'); copy.className = 'btn btn-primary'; copy.type = 'button';
      copy.addEventListener('click', function () {
        if (!dimensionsReady()) { setStatus('Informe a largura e a altura do cenário para converter pixels em mundo.', true); return; }
        try {
          var json = JSON.stringify(buildPackage(), null, 2);
          if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
            root.navigator.clipboard.writeText(json).then(function () { setStatus('Pacote validado copiado com geometria, entrada, saída e procedência oficial.'); })
              .catch(function () { output.value = json; output.focus(); output.select(); setStatus('Selecione e copie o JSON exibido.'); });
          } else { output.value = json; output.focus(); output.select(); setStatus('Selecione e copie o JSON exibido.'); }
        } catch (error) { setStatus(error.message, true); }
      });
      side.appendChild(copy);
      var importLabel = styled(el('label', 'Importar pacote de calibração (.json)'), 'display:block;margin-top:12px;font-size:12px;font-weight:700;color:#cbd5e1;');
      var importFile = el('input');
      importFile.type = 'file'; importFile.accept = 'application/json,.json';
      importFile.style.cssText = 'display:block;width:100%;margin-top:6px;color:#cbd5e1;';
      importFile.addEventListener('change', function () {
        var file = importFile.files && importFile.files[0];
        if (!file) return;
        if (typeof file.text !== 'function') { setStatus('Este navegador não permite ler o arquivo JSON selecionado.', true); return; }
        file.text().then(function (json) {
          var packageData = root.MWCampaignCalibrationPackage.parse(json);
          if (typeof options.onImportPackage === 'function') {
            var imported = options.onImportPackage(packageData);
            setStatus('Fase ' + imported.referenceImage + ' importada e validada no registro da campanha.');
          } else {
            setStatus('Pacote válido para a fase ' + packageData.stage.referenceImage + '. O registro da campanha não foi alterado.');
          }
          output.value = JSON.stringify(packageData, null, 2);
        }).catch(function (error) {
          setStatus('Importação recusada: ' + error.message, true);
        }).finally(function () { importFile.value = ''; });
      });
      importLabel.appendChild(importFile); side.appendChild(importLabel);
      workspace.appendChild(side); card.appendChild(workspace);
      panel.appendChild(card); doc.body.appendChild(panel);
      stageSelect.addEventListener('change', function () { loadReference(Number(stageSelect.value)); });
      [worldWidth, worldHeight, worldDepth, layerDepth, kind, materialId, collidable, destructible, health, elevatorTravelY, elevatorSpeed,
        stageId, stageTitle, stageDepth, spawnX, spawnY, exitX, exitY, actorKind, actorDefinition, actorZ].forEach(function (node) {
        node.addEventListener('change', function () { updateOutput(); saveDraft(); });
      });
      refreshList(); refreshActorList(); loadReference(1); return panel;
    }
    return Object.freeze({ open: open, close: close, get selections() { return selections.slice(); } });
  }

  root.MWCampaignCalibrationTool = Object.freeze({
    create: create,
    createDraftStore: createDraftStore,
    createRegionSelection: createRegionSelection,
    createActorCollisionBounds: createActorCollisionBounds,
    pixelRectFromDrag: pixelRectFromDrag
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
