(function (root) {
  'use strict';
  var FORMAT = 'metal-warriors-garage-backup';
  var VERSION = 1;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function serialize(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.slots) || snapshot.slots.length !== 7 ||
        !snapshot.inventory || !Array.isArray(snapshot.inventory.parts)) {
      throw new TypeError('Invalid garage snapshot');
    }
    return JSON.stringify({
      format: FORMAT,
      version: VERSION,
      exportedAt: new Date().toISOString(),
      snapshot: snapshot
    }, null, 2);
  }

  function parse(text) {
    var record;
    try {
      record = JSON.parse(String(text));
    } catch (error) {
      throw new Error('O arquivo não contém JSON válido');
    }
    if (!record || record.format !== FORMAT || record.version !== VERSION) {
      throw new Error('Formato ou versão de backup não reconhecidos');
    }
    if (!record.snapshot || !Array.isArray(record.snapshot.slots) ||
        record.snapshot.slots.length !== 7 || !record.snapshot.inventory ||
        !Array.isArray(record.snapshot.inventory.parts)) {
      throw new Error('O backup não contém uma garagem completa');
    }
    return clone(record.snapshot);
  }

  root.MWGarageBackup = Object.freeze({
    format: FORMAT,
    version: VERSION,
    serialize: serialize,
    parse: parse
  });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
