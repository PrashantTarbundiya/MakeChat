import { lazyFeature } from '../utils/lazyFeature.jsx';
import { forwardRef, Suspense } from 'react';
import ReactEChartsCore from 'echarts-for-react/esm/core';
import { init, dispose, getInstanceByDom, use as registerCharts } from 'echarts/core';
import { BarChart, LineChart, PieChart, ScatterChart, GraphChart } from 'echarts/charts';
import {
  DatasetComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { LabelLayout, LegacyGridContainLabel } from 'echarts/features';
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers';
import { needsFullChart } from '../utils/chartFeatures';

registerCharts([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  GraphChart,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  DatasetComponent,
  LabelLayout,
  LegacyGridContainLabel,
  CanvasRenderer,
  SVGRenderer,
]);
const engine = { init, dispose, getInstanceByDom };
const FullChart = lazyFeature(() => import('echarts-for-react'), 'the chart');

export default forwardRef(function ChartEngine(props, ref) {
  if (!needsFullChart(props.option)) return <ReactEChartsCore ref={ref} echarts={engine} {...props} />;
  return (
    <Suspense
      fallback={
        <div role="status" style={props.style}>
          Loading chart…
        </div>
      }
    >
      <FullChart ref={ref} {...props} />
    </Suspense>
  );
});
