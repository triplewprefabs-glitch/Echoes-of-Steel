// Audio procedural do Metal Warriors. Sem dependências do motor 3D.
(function initMetalWarriorsAudio() {
  var enabled = true;
  var screamCooldown = 0;
  var audioCtx = null;
  var noiseBuffer = null;
  function ensureAudioCtx() {
    if (!enabled) return null;
    if (!audioCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (!noiseBuffer && audioCtx) {
      var len = audioCtx.sampleRate * 0.6;
      noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      var ch = noiseBuffer.getChannelData(0);
      for (var i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audioCtx.sampleRate * 0.22));
      }
    }
    return audioCtx;
  }

  function playNoiseBurst(now, dur, filterFreq, filterType, gainVal) {
    if (!audioCtx || !noiseBuffer) return;
    var src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    var flt = audioCtx.createBiquadFilter();
    flt.type = filterType || 'bandpass';
    flt.frequency.setValueAtTime(filterFreq || 900, now);
    var g = audioCtx.createGain();
    g.gain.setValueAtTime(gainVal || 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(audioCtx.destination);
    src.start(now);
    src.stop(now + dur);
  }

  function playHumanScream() {
    if (!enabled || screamCooldown > 0) return;
    screamCooldown = 0.85;
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'sawtooth';
      var baseF = 440 + Math.random() * 140;
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.linearRampToValueAtTime(baseF * 1.18, now + 0.06);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.58, now + 0.26);
      g.gain.setValueAtTime(0.022, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.27);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    } catch (e) {}
  }

  function playSynth(type) {
    if (!enabled) return;
    try {
      var ctx = ensureAudioCtx();
      if (!ctx) return;
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'laser' || type === 'drone_fire') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(type === 'drone_fire' ? 1050 : 1280, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.075);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.085);
        playNoiseBurst(now, 0.045, 2200, 'highpass', 0.03);
      } else if (type === 'turret_fire') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
        gain.gain.setValueAtTime(0.075, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.16);
        playNoiseBurst(now, 0.12, 650, 'lowpass', 0.08);
      } else if (type === 'explosion' || type === 'rocket' || type === 'missile' || type === 'drill_dive') {
        playNoiseBurst(now, type === 'explosion' ? 0.34 : 0.22, type === 'explosion' ? 280 : 520, 'lowpass', 0.11);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(125, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
        osc.start(now);
        osc.stop(now + 0.30);
      } else if (type === 'saber_slash' || type === 'saw_cut') {
        playNoiseBurst(now, 0.18, type === 'saw_cut' ? 1600 : 1100, 'bandpass', 0.075);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(type === 'saw_cut' ? 320 : 520, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.17);
        gain.gain.setValueAtTime(0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
      } else if (type === 'grapple_shoot' || type === 'blink') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(type === 'blink' ? 320 : 620, now);
        osc.frequency.exponentialRampToValueAtTime(type === 'blink' ? 980 : 210, now + 0.14);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.16);
      } else if (type === 'hologram_spawn' || type === 'vortex') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(540, now + 0.24);
        gain.gain.setValueAtTime(0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.26);
      } else if (type === 'flamethrower') {
        playNoiseBurst(now, 0.08, 720, 'bandpass', 0.065);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(85, now + 0.12);
        gain.gain.setValueAtTime(0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.start(now);
        osc.stop(now + 0.14);
      }
    } catch (e) {}
  }


  function setEnabled(value) { enabled = !!value; }
  function update(dt) { if (screamCooldown > 0) screamCooldown = Math.max(0, screamCooldown - dt); }
  window.MWAudio = { playSynth: playSynth, playHumanScream: playHumanScream, setEnabled: setEnabled, update: update };
})();
