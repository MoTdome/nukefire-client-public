'use strict';

// Electron reports CPU in percent, and working set in KiB. Missing values
// are not zero; keep them absent instead of misleading diagnostics.
function summarizeProcessMetrics(metrics, version = '') {
  const result = { clientVersion: String(version), processCount: 0 };
  for (const metric of Array.isArray(metrics) ? metrics : []) {
    if (!metric || typeof metric !== 'object') continue;
    result.processCount++;
    const kind = ({ Browser: 'main', Tab: 'renderer', GPU: 'gpu' })[metric.type] || 'other';
    const cpu = metric.cpu?.percentCPUUsage;
    const memory = metric.memory?.workingSetSize;
    for (const [value, suffix, multiplier] of [[cpu, 'CpuPercent', 1], [memory, 'WorkingSetBytes', 1024]]) {
      if (!Number.isFinite(value) || value < 0) continue;
      for (const prefix of ['processTotal', `process_${kind}`]) {
        const key = prefix + suffix;
        result[key] = (result[key] || 0) + value * multiplier;
      }
    }
  }
  return result;
}
module.exports = { summarizeProcessMetrics };
