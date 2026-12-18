// Route uncommon plots and optional components to the complete ECharts build.
const common = new Set(['line', 'bar', 'pie', 'scatter', 'graph']);
const advanced = [
  'geo',
  'calendar',
  'polar',
  'radar',
  'singleAxis',
  'parallel',
  'matrix',
  'graphic',
  'toolbox',
  'brush',
  'timeline',
  'dataZoom',
  'visualMap',
  'thumbnail',
  'aria',
  'markPoint',
  'markLine',
  'markArea',
];
export function needsFullChart(option) {
  if (!option?.series || advanced.some((key) => option[key] != null)) return true;
  if ([option.dataset].flat().some((source) => source?.transform)) return true;
  if ([option.xAxis, option.yAxis].flat().some((axis) => axis?.breaks || axis?.jitter)) return true;
  return [option.series]
    .flat()
    .some(
      (series) =>
        !common.has(series?.type) ||
        series.markPoint ||
        series.markLine ||
        series.markArea ||
        series.universalTransition ||
        (series.coordinateSystem && !['cartesian2d', 'none'].includes(series.coordinateSystem)),
    );
}
