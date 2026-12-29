// SPDX-License-Identifier: GPL-2.0-or-later
export function readMeasurements(sim) {
  const time = sim.getTime();
  return Array.from(sim.getElements(), (elm, i) => {
    const get = name => {
      try { const n = elm[name]?.(); return typeof n === 'number' && Number.isFinite(n) ? n : null; }
      catch { return null; }
    };
    const posts = get('getPostCount');
    return { time, index: i + 1, type: String(elm.getType()), posts,
      voltage: posts === 2 ? get('getVoltageDiff') : null,
      current: posts === 2 ? get('getCurrent') : null };
  });
}
export function toCSV(rows) {
  const cols = ['time','index','type','posts','voltage','current'];
  const names = ['time_s','element_index','type','posts','voltage_V','current_A'];
  const cell = v => {
    if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '';
    if (typeof v === 'number') return String(v);
    let s = String(v);
    if (/^[\s]*[=+@-]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return [names.join(','), ...rows.map(r => cols.map(k => cell(r[k])).join(','))].join('\r\n') + '\r\n';
}
