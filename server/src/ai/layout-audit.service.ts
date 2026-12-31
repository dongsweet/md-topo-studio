import { Injectable } from '@nestjs/common';
import { renderMdTopo, type LayoutResult, type Point } from 'md-topo';

export interface LayoutAuditReport {
  width: number;
  height: number;
  aspectRatio: number;
  nodeCount: number;
  groupCount: number;
  edgeCount: number;
  findings: string[];
}

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function boxesOverlap(a: Box, b: Box, pad = 2): boolean {
  return (
    a.x1 < b.x2 - pad &&
    a.x2 > b.x1 + pad &&
    a.y1 < b.y2 - pad &&
    a.y2 > b.y1 + pad
  );
}

function estimateLabelBox(pos: Point, label: string): Box {
  const lines = label.split(/\\n|\n/);
  const maxChars = Math.max(...lines.map((l) => l.length), 1);
  // Approximate mixed CJK/ASCII label width & height
  const w = Math.min(260, Math.max(44, maxChars * 11 + 14));
  const h = lines.length * 16 + 8;
  return {
    x1: pos.x - w / 2,
    y1: pos.y - h / 2,
    x2: pos.x + w / 2,
    y2: pos.y + h / 2,
  };
}

function segmentsIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const aHoriz = Math.abs(a1.y - a2.y) < 1;
  const bHoriz = Math.abs(b1.y - b2.y) < 1;
  if (aHoriz === bHoriz) return false;

  const h1 = aHoriz ? a1 : b1;
  const h2 = aHoriz ? a2 : b2;
  const v1 = aHoriz ? b1 : a1;
  const v2 = aHoriz ? b2 : a2;

  const minHx = Math.min(h1.x, h2.x);
  const maxHx = Math.max(h1.x, h2.x);
  const minVy = Math.min(v1.y, v2.y);
  const maxVy = Math.max(v1.y, v2.y);

  return (
    v1.x > minHx + 4 &&
    v1.x < maxHx - 4 &&
    h1.y > minVy + 4 &&
    h1.y < maxVy - 4
  );
}

@Injectable()
export class LayoutAuditService {
  auditDsl(source: string): LayoutAuditReport | null {
    try {
      const { layout } = renderMdTopo(source);
      return this.inspectLayout(layout);
    } catch {
      return null;
    }
  }

  inspectLayout(layout: LayoutResult): LayoutAuditReport {
    const findings: string[] = [];
    const width = Math.round(layout.width);
    const height = Math.round(layout.height);
    const aspectRatio =
      height > 0 ? Math.round((width / height) * 100) / 100 : 1;

    // 1. Check canvas proportions (overly tall narrow tower vs balanced horizontal layout)
    if (height > 650 && aspectRatio < 0.72 && layout.groups.length >= 2) {
      findings.push(
        `整体构图偏细长（${width}×${height}，宽高比 ${aspectRatio}），且包含 ${layout.groups.length} 个区域分组；建议评估将并列区域用 \`row:\` 嵌套多个 \`group\` 横向并排，使构图更均衡舒展。`
      );
    } else if (width > 1600 && aspectRatio > 3.2) {
      findings.push(
        `整体构图过于扁长（${width}×${height}，宽高比 ${aspectRatio}），建议合理分层或使用 \`grid:\` 收敛横向宽度。`
      );
    }

    // 2. Check overly long group titles or node labels that lack line breaks
    for (const g of layout.groups) {
      if (g.title.length > 22) {
        findings.push(
          `分组标题「${g.title}」过长（${g.title.length} 字），容易与上方或周边连线拥挤，建议精简标题。`
        );
      }
    }

    // 3. Check edge / trunk labels overlapping nodes or group title headers
    const nodeBoxes = Array.from(layout.nodes.values()).map((n) => ({
      id: n.id,
      label: n.label,
      box: { x1: n.x, y1: n.y, x2: n.x + n.width, y2: n.y + n.height },
    }));

    const groupHeaderBoxes = layout.groups.map((g) => ({
      title: g.title,
      box: {
        x1: g.x + 8,
        y1: g.y - 12,
        x2: Math.min(g.x + g.width - 8, g.x + 20 + g.title.length * 13),
        y2: g.y + 18,
      },
    }));

    const checkLabel = (label: string | undefined, pos: Point | undefined) => {
      if (!label || !pos) return;
      const lBox = estimateLabelBox(pos, label);
      for (const n of nodeBoxes) {
        if (boxesOverlap(lBox, n.box, 2)) {
          findings.push(
            `连线标签「${label.replace(/\n/g, ' ')}」与节点「${n.id}」边框发生重叠，建议精简标签文字、用 \\n 换行、或调整节点间距/端口位置。`
          );
          break;
        }
      }
      for (const g of groupHeaderBoxes) {
        if (boxesOverlap(lBox, g.box, 2)) {
          findings.push(
            `连线标签「${label.replace(/\n/g, ' ')}」与分组标题「${g.title}」发生重叠，建议精简分组标题或微调连线标签/连接端口。`
          );
          break;
        }
      }
    };

    for (const e of layout.edges) {
      checkLabel(e.spec.label, e.labelPos);
    }
    for (const t of layout.trunks) {
      checkLabel(t.spec.label, t.labelPos);
    }

    // 4. Count orthogonal wire crossings across edges
    let crossings = 0;
    for (let i = 0; i < layout.edges.length; i++) {
      const ptsA = layout.edges[i].points;
      for (let j = i + 1; j < layout.edges.length; j++) {
        const ptsB = layout.edges[j].points;
        for (let a = 0; a < ptsA.length - 1; a++) {
          for (let b = 0; b < ptsB.length - 1; b++) {
            if (segmentsIntersect(ptsA[a], ptsA[a + 1], ptsB[b], ptsB[b + 1])) {
              crossings += 1;
            }
          }
        }
      }
    }
    if (crossings >= 3) {
      findings.push(
        `检测到 ${crossings} 处连线交叉，建议调整同排节点顺序、使用专用多端口（top:/bottom:）或使用 \`bus:\` 平行总线减少交叉。`
      );
    }

    return {
      width,
      height,
      aspectRatio,
      nodeCount: layout.nodes.size,
      groupCount: layout.groups.length,
      edgeCount: layout.edges.length + layout.trunks.length,
      findings: findings.slice(0, 8),
    };
  }

  formatReportForPrompt(report: LayoutAuditReport | null): string {
    if (!report) return '';
    const header = `画布尺寸：${report.width}×${report.height}（宽高比 ${report.aspectRatio}），共 ${report.nodeCount} 个节点、${report.groupCount} 个分组、${report.edgeCount} 条连线/总线。`;
    if (report.findings.length === 0) {
      return `${header}\n引擎几何体检未发现明显重叠，请重点从视觉构图美感、信息层级、配色协调与专业架构表达角度审视成品图。`;
    }
    return [
      header,
      '引擎自动检测到的潜在排版缺陷：',
      ...report.findings.map((f, idx) => `${idx + 1}. ${f}`),
    ].join('\n');
  }
}
