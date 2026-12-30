import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { renderMdTopo, type ThemeMode } from 'md-topo';
import { renderMarkdownWithMdTopo } from 'md-topo/markdown';
import type { DocMode } from '../types';
import {
  copyTextWithFallback,
  downloadPngFromSvg,
  downloadSvgString,
  sanitizeFilename,
} from '../utils/export';

interface PreviewPaneProps {
  docName: string;
  mode: DocMode;
  source: string;
  theme: ThemeMode;
  showPorts: boolean;
  onRenderStateChange: (state: { svg: string; error: string | null }) => void;
}

export const PreviewPane: React.FC<PreviewPaneProps> = ({
  docName,
  mode,
  source,
  theme,
  showPorts,
  onRenderStateChange,
}) => {
  const [zoom, setZoom] = useState(1);
  const mdContainerRef = useRef<HTMLDivElement>(null);

  const rendered = useMemo(() => {
    if (mode === 'markdown') {
      const html = renderMarkdownWithMdTopo(source, { theme, showPorts });
      return { kind: 'markdown' as const, html, svg: '', error: null };
    }
    try {
      const { svg } = renderMdTopo(source, { theme, showPorts });
      return { kind: 'dsl' as const, html: '', svg, error: null };
    } catch (err) {
      return {
        kind: 'dsl' as const,
        html: '',
        svg: '',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [mode, source, theme, showPorts]);

  // Reset zoom when switching mode
  useEffect(() => {
    setZoom(1);
  }, [mode]);

  // Notify parent of DSL SVG / error state
  useEffect(() => {
    if (rendered.kind === 'dsl') {
      onRenderStateChange({ svg: rendered.svg, error: rendered.error });
    }
  }, [rendered, onRenderStateChange]);

  // Enhance embedded ```mdtopo diagrams inside Markdown with per-diagram Copy/SVG/PNG buttons
  useEffect(() => {
    if (rendered.kind !== 'markdown') return;
    const container = mdContainerRef.current;
    if (!container) return;

    const baseName = sanitizeFilename(docName, 'md-topo-doc');
    const diagrams = container.querySelectorAll<HTMLElement>('.mdtopo-diagram');
    let firstSvg = '';

    diagrams.forEach((box, idx) => {
      const existingBar = box.querySelector('.mdtopo-diagram-actions');
      existingBar?.remove();

      const svgEl = box.querySelector('svg');
      if (!svgEl) return;
      const svgMarkup = svgEl.outerHTML;
      if (!firstSvg) firstSvg = svgMarkup;

      const suffix = diagrams.length > 1 ? `_${idx + 1}` : '';
      const fileBase = `${baseName}${suffix}`;

      const bar = document.createElement('div');
      bar.className = 'mdtopo-diagram-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'mdtopo-diagram-btn';
      copyBtn.textContent = '复制 SVG';
      copyBtn.onclick = async () => {
        const ok = await copyTextWithFallback(svgMarkup);
        if (ok) {
          copyBtn.textContent = '已复制 ✓';
          setTimeout(() => {
            copyBtn.textContent = '复制 SVG';
          }, 1200);
        }
      };

      const svgBtn = document.createElement('button');
      svgBtn.type = 'button';
      svgBtn.className = 'mdtopo-diagram-btn';
      svgBtn.textContent = '导出 SVG';
      svgBtn.onclick = () => downloadSvgString(svgMarkup, fileBase);

      const pngBtn = document.createElement('button');
      pngBtn.type = 'button';
      pngBtn.className = 'mdtopo-diagram-btn';
      pngBtn.textContent = '导出 PNG';
      pngBtn.onclick = async () => {
        try {
          await downloadPngFromSvg(svgMarkup, fileBase, theme);
        } catch (err) {
          alert(err instanceof Error ? err.message : String(err));
        }
      };

      bar.appendChild(copyBtn);
      bar.appendChild(svgBtn);
      bar.appendChild(pngBtn);
      box.appendChild(bar);
    });

    onRenderStateChange({ svg: firstSvg, error: null });
  }, [rendered, docName, theme, onRenderStateChange]);

  return (
    <section
      className={`flex-1 min-w-0 relative flex flex-col overflow-hidden ${
        theme === 'dark' ? 'bg-slate-950' : 'bg-slate-100'
      }`}
    >
      <div className="flex-1 overflow-auto p-6">
        {rendered.kind === 'markdown' ? (
          <div
            ref={mdContainerRef}
            className="markdown-doc"
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        ) : rendered.svg ? (
          <div className="min-h-full min-w-full flex items-start justify-center">
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top center',
              }}
              className="transition-transform duration-100"
              dangerouslySetInnerHTML={{ __html: rendered.svg }}
            />
          </div>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-slate-400">
            {rendered.error ? '源码存在语法错误，请查看左侧错误提示' : '暂无可渲染内容'}
          </div>
        )}
      </div>

      {/* Zoom controls for TOPO mode */}
      {mode === 'dsl' && (
        <div className="absolute right-4 bottom-4 flex items-center gap-1 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur shadow-sm">
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(0.4, Math.round((z - 0.15) * 100) / 100))
            }
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="缩小"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono w-11 text-center text-slate-700 dark:text-slate-200">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(2, Math.round((z + 0.15) * 100) / 100))
            }
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="放大"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="重置为 100%"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      )}
    </section>
  );
};
