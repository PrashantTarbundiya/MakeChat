// Keep chart input declarative. Never render model-supplied HTML tooltips or external images.
export function chartOption(text) {
  const source = text.match(/\[KNOWLEDGE_GRAPH\]([\s\S]*?)\[\/KNOWLEDGE_GRAPH\]/i)?.[1] || text;
  const value = JSON.parse(
    source
      .trim()
      .replace(/^```\w*\s*/, '')
      .replace(/```\s*$/, ''),
    (key, v) => {
      if (
        [
          '__proto__',
          'prototype',
          'constructor',
          'graphic',
          'toolbox',
          'formatter',
          'tooltip',
          'link',
          'sublink',
          'image',
        ].includes(key)
      )
        return undefined;
      if (typeof v === 'string' && /^image:\/\//i.test(v)) return undefined;
      return v;
    },
  );
  let series = value.series;
  if (Array.isArray(value.nodes)) {
    const nodes = value.nodes.map((n, i) => ({
      name: String(n.name ?? n.label ?? n.id ?? n),
      id: String(n.id ?? n.name ?? n.label ?? i),
      symbolSize: 26,
    }));
    const aliases = new Map();
    nodes.forEach((n) => {
      aliases.set(n.id, n.id);
      aliases.set(n.name, n.id);
    });
    const resolve = (key) => aliases.get(String(key)) ?? nodes[key]?.id;
    const links = (value.links || value.edges || [])
      .map((edge) => ({
        source: resolve(edge.source ?? edge.from),
        target: resolve(edge.target ?? edge.to),
        name: String(edge.label ?? edge.relation ?? ''),
      }))
      .filter((l) => l.source != null && l.target != null);
    series = [
      {
        type: 'graph',
        layout: 'force',
        data: nodes,
        links,
        label: { show: true, position: 'bottom' },
        force: { repulsion: 240, edgeLength: [55, 130] },
        lineStyle: { color: '#88a6a2', width: 1.5 },
      },
    ];
  }
  if (!series) throw Error('Expected chart data');
  const plots = (Array.isArray(series) ? series : [series]).map((s) => {
    if (!s?.type) throw Error('Missing chart type');
    return s.type === 'graph' ? { layout: 'force', ...s, roam: true, draggable: true } : s;
  });
  if (!plots.length) throw Error('Empty chart');
  const axes = plots.some((s) => ['line', 'bar', 'scatter'].includes(s.type));
  return {
    backgroundColor: 'transparent',
    animation: false,
    color: ['#61d7b0', '#87baff', '#edb577', '#ce99ed', '#f08998'],
    tooltip: { renderMode: 'richText', confine: true },
    legend: value.legend,
    dataset: value.dataset,
    radar: value.radar,
    visualMap: value.visualMap,
    grid: value.grid || { top: 32, bottom: 28, left: 24, right: 24, containLabel: true },
    xAxis: value.xAxis ?? (axes ? { type: 'category' } : undefined),
    yAxis: value.yAxis ?? (axes ? { type: 'value' } : undefined),
    series: plots,
  };
}
