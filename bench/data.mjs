export const workloads = {
  smoke: [100, 200, 20],
  A: [1000, 3000, 200],
  B: [10000, 30000, 300],
  C: [20000, 60000, 300],
  D: [10000, 30000, 300],
  E: [100000, 300000, 30],
  E25: [25000, 75000, 30],
  E50: [50000, 150000, 30],
  E75: [75000, 225000, 30],
  B1: [1000, 3000, 300],
  C1: [1000, 3000, 200],
  D1: [1000, 3000, 300],
};
export function graphData(name, icon) {
  let seed = 732451;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const [n, m, labels] = workloads[name];
  const capacity = name.startsWith('E');
  const size = name === 'A' || name === 'smoke' ? 18 : capacity ? 3 : 7;
  const cols = Math.ceil(Math.sqrt(n * 1.84));
  const rows = Math.ceil(n / cols);
  const nodes = Array.from({ length: n }, (_, i) => {
    const x = 60 + (((i % cols) + 0.5) * 1800) / cols,
      y = 50 + ((Math.floor(i / cols) + 0.5) * 960) / rows;
    const style = { x, y, size, lineWidth: 0, fill: ['#4479c3', '#35a18a', '#9064ca'][i % 3] };
    if (i === 0) Object.assign(style, { fill: '#e53747', size: 22 });
    if (i % Math.floor(n / labels) === 0 && i < Math.floor(n / labels) * labels) {
      Object.assign(style, {
        labelText: '测点' + i,
        labelPlacement: 'bottom',
        labelFill: '#17263b',
        labelFontSize: 11,
        labelFontFamily: 'Arial, sans-serif',
        labelOffsetY: 2,
      });
    }
    if (name === 'A' && i % 10 === 1) {
      Object.assign(style, {
        icon: true,
        iconSrc: icon,
        iconWidth: 12,
        iconHeight: 12,
        badge: true,
        badges: [{ text: '1', placement: 'right-top', fill: 'white', backgroundFill: '#e54646' }],
      });
    }
    return { id: 'n' + i, style };
  });
  const edges = Array.from({ length: m }, (_, i) => {
    const a = name.startsWith('C') && i < n / 2 ? 0 : 1 + Math.floor(rand() * (n - 1));
    const b = a === 0 ? i + 1 : 1 + ((a + Math.floor(rand() * Math.min(n - 2, cols * 2))) % (n - 1));
    const style = { stroke: '#8ca1bc', lineWidth: capacity ? 0.6 : 1, opacity: 0.65 };
    if (!capacity && i % 5 === 0) Object.assign(style, { endArrow: true, endArrowSize: 5 });
    if (name === 'A' && i % 10 === 0) style.lineDash = [5, 3];
    return {
      id: 'e' + i,
      source: 'n' + a,
      target: 'n' + b,
      type: name === 'A' && i % 10 === 2 ? 'quadratic' : 'line',
      style,
    };
  });
  return { nodes, edges };
}
