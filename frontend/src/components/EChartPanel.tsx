import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart, ScatterChart, BarChart, RadarChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  DataZoomComponent,
  TitleComponent,
  RadarComponent,
} from 'echarts/components';
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';

echarts.use([
  LineChart,
  ScatterChart,
  BarChart,
  RadarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  DataZoomComponent,
  TitleComponent,
  RadarComponent,
  CanvasRenderer,
  SVGRenderer,
]);

export interface EChartPanelHandle {
  exportPng: (filename: string, backgroundColor: string, exportOption?: EChartsCoreOption) => void;
  exportSvg: (filename: string, exportOption?: EChartsCoreOption) => void;
}

interface EChartPanelProps {
  option: EChartsCoreOption;
  className?: string;
  height?: string;
  themeMode: 'light' | 'dark';
}

export const EChartPanel = forwardRef<EChartPanelHandle, EChartPanelProps>(
  ({ option, className = '', height = '420px', themeMode }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const chartRef = useRef<echarts.ECharts | null>(null);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const chart = echarts.init(el, undefined, { renderer: 'canvas' });
      chartRef.current = chart;

      const observer = new ResizeObserver(() => {
        chart.resize();
      });
      observer.observe(el);

      return () => {
        observer.disconnect();
        chart.dispose();
        chartRef.current = null;
      };
    }, []);

    useEffect(() => {
      const chart = chartRef.current;
      if (!chart) return;
      chart.setOption(option, { notMerge: true, lazyUpdate: false });
    }, [option, themeMode]);

    useImperativeHandle(ref, () => ({
      exportPng(filename: string, backgroundColor: string, exportOption?: EChartsCoreOption) {
        const chart = chartRef.current;
        if (!chart) return;
        let dataUrl = '';
        if (exportOption) {
          const width = containerRef.current?.clientWidth || 1000;
          const heightPx = containerRef.current?.clientHeight || 480;
          const offscreen = document.createElement('div');
          offscreen.style.width = `${width}px`;
          offscreen.style.height = `${heightPx}px`;
          offscreen.style.position = 'fixed';
          offscreen.style.left = '-9999px';
          document.body.appendChild(offscreen);
          const tmp = echarts.init(offscreen, undefined, { renderer: 'canvas' });
          tmp.setOption({ ...exportOption, animation: false });
          dataUrl = tmp.getDataURL({ type: 'png', pixelRatio: 3, backgroundColor });
          tmp.dispose();
          document.body.removeChild(offscreen);
        } else {
          dataUrl = chart.getDataURL({ type: 'png', pixelRatio: 3, backgroundColor });
        }
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        a.click();
      },
      exportSvg(filename: string, exportOption?: EChartsCoreOption) {
        const width = containerRef.current?.clientWidth || 1000;
        const heightPx = containerRef.current?.clientHeight || 480;
        const offscreen = document.createElement('div');
        offscreen.style.width = `${width}px`;
        offscreen.style.height = `${heightPx}px`;
        offscreen.style.position = 'fixed';
        offscreen.style.left = '-9999px';
        document.body.appendChild(offscreen);
        const tmp = echarts.init(offscreen, undefined, { renderer: 'svg' });
        tmp.setOption({ ...(exportOption ?? option), animation: false });
        const svgStr = tmp.renderToSVGString();
        tmp.dispose();
        document.body.removeChild(offscreen);

        const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      },
    }));

    return <div ref={containerRef} className={className} style={{ width: '100%', height }} />;
  }
);

EChartPanel.displayName = 'EChartPanel';
