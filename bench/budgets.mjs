import { pathToFileURL } from 'node:url';
import { json } from './aggregate.mjs';

/** The original design's A–D acceptance criteria, kept separate from portable unit tests. */
export function checkBudgets(data) {
  const criteria = [];
  const check = (id, description, value, limit, unit = 'ms') => {
    criteria.push({ id, description, value, limit, unit, passed: Number.isFinite(value) && value <= limit });
  };
  for (const item of data.cases.filter((c) => ['A', 'B', 'C', 'D'].includes(c.id))) {
    const { id } = item;
    const gl = item.results.find((r) => r.engine === 'gl6');
    const cold = item.independent.find((r) => r.engine === 'gl6') ?? gl;
    if (id === 'A' || id === 'B')
      check(id, '首次命中最慢一轮', Math.max(gl?.hitMs.max, cold?.hitMs.max), id === 'A' ? 1000 : 2000);
    if (id !== 'D') {
      const limit = { A: 20, B: 25, C: 33 }[id];
      for (const row of [gl, ...(cold === gl ? [] : [cold])]) {
        check(id, (row?.pageCount > 1 ? '多页' : '单页') + '帧间隔 P95 最差一轮', row?.time.p95.max, limit);
      }
    }
    if (id === 'B' || id === 'D') {
      const trace = data.presentation?.find((r) => r.mode === (id === 'B' ? 'pointer' : 'changes'));
      check(
        id,
        id === 'B' ? '悬停至颜色变化的截图 P95' : '批量写入至颜色变化的截图 P95',
        trace?.capture.p95,
        50,
      );
      check(
        id,
        '未匹配颜色的输入占比',
        trace ? 100 * (1 - trace.capture.samples / trace.inputs) : undefined,
        5,
        '%',
      );
    }
    if (id === 'C')
      check(id, '松开后端点错误数', data.feedback?.find((f) => f.type === 'drag')?.wrong, 0, '条');
    if (id === 'D') {
      check(id, '单页最少一轮未完成的批次', gl ? Math.max(0, 600 - gl.samples.min) : undefined, 0, '批');
      check(id, '多页最少一轮未完成的批次', cold ? Math.max(0, 600 - cold.samples.min) : undefined, 0, '批');
      check(id, '更新期间额外布局', data.phases?.find((p) => p.name === 'D')?.layouts, 0, '次');
    }
  }
  check('F', '20 轮销毁后未释放的监测项', data.lifecycle?.remaining, 0, '项');
  return criteria;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const data = await json(process.argv[2] || 'reports/summary.json');
  const checks = checkBudgets(data);
  console.table(checks);
  if (checks.some((c) => !c.passed)) process.exitCode = 1;
}
