(function attachTelemetry(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NukeFireTelemetry = api;
})(typeof window !== 'undefined' ? window : globalThis, function createTelemetryApi() {
  'use strict';
  const numeric = Object.freeze([
    'alignment', 'balance', 'command_stack', 'damcon', 'damcon_bps', 'damcon_spell',
    'damcon_mana', 'damage_reduction', 'damcon_ascension_bps', 'dps', 'experience_tnr',
    'experience_tnr_max', 'group_level', 'lifetime_remorts', 'current_remorts', 'class_remorts',
    'material_silverdisc', 'material_embercore', 'material_dinobrain',
    'room_mobs', 'room_players', 'room_followers', 'weight_wait_penalty'
  ]);
  const validNumber = value => typeof value === 'number' && Number.isFinite(value);
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  function telemetryFields(body) {
    const out = {};
    if (!object(body)) return out;
    for (const key of numeric) if (validNumber(body[key])) out[key] = body[key];
    if (typeof body.position === 'string') out.position = body.position;
    if (Array.isArray(body.combo) && body.combo.length === 3 && body.combo.every(v => typeof v === 'string')) {
      out.combo = body.combo.slice();
    }
    for (const [name, keys] of Object.entries({
      focus: ['name', 'value'], weight: ['worn', 'carried', 'effective', 'penalty'], items: ['count', 'penalty']
    })) {
      if (!object(body[name])) continue;
      const result = {};
      for (const key of keys) {
        const value = body[name][key];
        if (key === 'name' ? typeof value === 'string' : validNumber(value)) result[key] = value;
      }
      if (Object.keys(result).length) out[name] = result;
    }
    return out;
  }
  function telemetryMsdp(body) {
    return Object.fromEntries(Object.entries(telemetryFields(body)).map(([key, value]) => [key.toUpperCase(), value]));
  }
  // One scalar projection for both visual and on-demand Reader vitals.
  // Distinguish a real zero, a legacy whole percent, and unavailable data.
  function combatTelemetryValues(body) {
    return {
      damconBps: validNumber(body?.damcon_bps) ? body.damcon_bps : null,
      damcon: validNumber(body?.damcon_bps) ? null : (validNumber(body?.damcon) ? body.damcon : null),
      dps: validNumber(body?.dps) ? body.dps : null,
      classRemorts: validNumber(body?.class_remorts) ? body.class_remorts : null
    };
  }
  function formatCombatTelemetryVitals(values) {
    const damcon = values.damconBps !== null
      ? (values.damconBps / 100).toFixed(2)
      : (values.damcon !== null ? values.damcon.toLocaleString('en-US') : null);
    const dps = values.dps !== null ? values.dps.toLocaleString('en-US') : null;
    const parts = [];
    if (dps !== null) parts.push(dps + ' DPS');
    if (damcon !== null) parts.push(damcon + '% reference DAMCON');
    if (values.classRemorts !== null) parts.push(values.classRemorts.toLocaleString('en-US') + ' class remorts');
    return {
      damcon: damcon === null ? 'Unavailable' : damcon + '%',
      dps: dps === null ? 'Unavailable' : dps,
      damconSpeech: damcon === null ? 'Reference melee DAMCON unavailable' : 'Reference melee DAMCON ' + damcon + ' percent',
      dpsSpeech: dps === null ? 'Damage per second unavailable' : 'Damage per second, rolling 15 seconds: ' + dps,
      summary: parts.join(' · ') || 'Unavailable'
    };
  }
  const groups = ['combat', 'progress', 'room', 'load'];
  function telemetryLines(body, section = 'all') {
    const t = telemetryFields(body);
    if (!Object.keys(t).length) return ['Telemetry unavailable. The server may not support NukeFire.Telemetry, or you may not be logged in yet.'];
    const num = v => validNumber(v) ? v.toLocaleString('en-US') : 'unavailable';
    const pct = v => validNumber(v) ? num(v) + '%' : 'unavailable';
    const bps = v => validNumber(v) ? (v / 100).toFixed(2) + '%' : 'unavailable';
    const str = v => typeof v === 'string' ? (v || 'none') : 'unavailable';
    const lines = {
      combat: [
        'Combat telemetry:',
        'Reference melee DAMCON: ' + (validNumber(t.damcon_bps) ? bps(t.damcon_bps) : pct(t.damcon)),
        'DAMCON spell only: ' + pct(t.damcon_spell),
        'Nominal Mana Shield: ' + pct(t.damcon_mana),
        'Maximum conditional Ascension Guard: ' + bps(t.damcon_ascension_bps),
        'Flat damage reduction: ' + num(t.damage_reduction) + ' points',
        'Damage per second, rolling 15 seconds: ' + num(t.dps),
        'Combo: ' + (t.combo ? t.combo.map((v, i) => (i + 1) + ': ' + str(v)).join(', ') : 'unavailable'),
        'Focus: ' + str(t.focus?.name) + '; mana held: ' + num(t.focus?.value)
      ],
      progress: [
        'Progress telemetry:',
        'Ordinary experience to remort or secondary training: ' + num(t.experience_tnr) + ' of ' + num(t.experience_tnr_max),
        'Remorts: lifetime ' + num(t.lifetime_remorts) + ', current ' + num(t.current_remorts) + ', class ' + num(t.class_remorts),
        'Personal group-power level: ' + num(t.group_level),
        'Alignment: ' + num(t.alignment),
        'Stored bank credits: ' + num(t.balance),
        'Stored materials: silver discs ' + num(t.material_silverdisc) + ', ember cores ' + num(t.material_embercore) + ', dino brains ' + num(t.material_dinobrain)
      ],
      room: [
        'Room telemetry:',
        'Position: ' + str(t.position),
        'Visible room counts: mobs ' + num(t.room_mobs) + ', players including self ' + num(t.room_players) + ', direct followers ' + num(t.room_followers)
      ],
      load: [
        'Load telemetry:',
        'Weight in pounds: worn ' + num(t.weight?.worn) + ', carried ' + num(t.weight?.carried) + ', effective ' + num(t.weight?.effective),
        'Weight skill penalty: ' + num(t.weight?.penalty),
        'Weight-only combat wait: ' + num(t.weight_wait_penalty) + ' pulses',
        'Items: ' + num(t.items?.count) + '; item skill penalty: ' + num(t.items?.penalty),
        'Queued input blocks: ' + num(t.command_stack)
      ]
    };
    return section === 'all' ? groups.flatMap(key => lines[key]) : (lines[section] || []);
  }
  return { telemetryFields, telemetryMsdp, telemetryLines, combatTelemetryValues, formatCombatTelemetryVitals, groups };
});
