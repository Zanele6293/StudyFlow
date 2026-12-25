import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Layers, Play } from 'lucide-react';
import type { VisualDiagram } from '../types';

interface VisualDiagramPanelProps {
  diagram: VisualDiagram;
  onDownloadNotice?: (msg: string) => void;
}

export const VisualDiagramPanel: React.FC<VisualDiagramPanelProps> = ({ diagram, onDownloadNotice }) => {
  const [stepperOpen, setStepperOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  const steps = diagram.step_by_step_trace || [];
  const activeStep = stepperOpen && steps[stepIdx] ? steps[stepIdx] : null;
  const activeNodeId = activeStep?.node_id ?? null;

  // Compute clean deterministic node positions grouped by zone columns
  const layout = useMemo(() => {
    const zones = diagram.zones?.length ? diagram.zones : [{ id: 'z1', label: 'Core Flow' }];
    const nodes = diagram.nodes || [];
    const colWidth = 230;
    const colGap = 42;
    const padX = 20;
    const topY = 58;
    const nodeH = 66;
    const nodeGapY = 24;

    const zoneBoxes: Array<{ id: string; label: string; x: number; y: number; w: number; h: number }> = [];
    const nodePos = new Map<string, { x: number; y: number; w: number; h: number; title: string; subtitle: string; zoneId: string }>();

    let maxNodesInZone = 1;
    const nodesByZone = zones.map((z) => {
      const matched = nodes.filter((n) => n.zone_id === z.id);
      if (matched.length > maxNodesInZone) maxNodesInZone = matched.length;
      return { zone: z, items: matched };
    });

    // Any orphaned nodes go into first zone
    const assignedIds = new Set(nodesByZone.flatMap((g) => g.items.map((n) => n.id)));
    const orphans = nodes.filter((n) => !assignedIds.has(n.id));
    if (orphans.length > 0 && nodesByZone.length > 0) {
      nodesByZone[0].items = [...nodesByZone[0].items, ...orphans];
      if (nodesByZone[0].items.length > maxNodesInZone) maxNodesInZone = nodesByZone[0].items.length;
    }

    const innerH = maxNodesInZone * nodeH + Math.max(0, maxNodesInZone - 1) * nodeGapY;
    const boxH = innerH + 56;
    const totalW = padX * 2 + zones.length * colWidth + Math.max(0, zones.length - 1) * colGap;
    const totalH = topY + boxH + 24;

    nodesByZone.forEach(({ zone, items }, zIdx) => {
      const zx = padX + zIdx * (colWidth + colGap);
      zoneBoxes.push({ id: zone.id, label: zone.label, x: zx, y: topY - 12, w: colWidth, h: boxH });
      items.forEach((n, nIdx) => {
        const nx = zx + 14;
        const ny = topY + 28 + nIdx * (nodeH + nodeGapY);
        nodePos.set(n.id, {
          x: nx,
          y: ny,
          w: colWidth - 28,
          h: nodeH,
          title: n.title,
          subtitle: n.subtitle,
          zoneId: zone.id,
        });
      });
    });

    return { zoneBoxes, nodePos, totalW: Math.max(480, totalW), totalH: Math.max(220, totalH) };
  }, [diagram]);

  const handleDownloadSvg = () => {
    const svgEl = document.getElementById('sf-concept-diagram-svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const raw = serializer.serializeToString(svgEl);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(diagram.title || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    onDownloadNotice?.('Downloaded clean vector diagram (.svg).');
  };

  if (!diagram.nodes?.length) {
    return (
      <div
        className="rounded-xl border p-6 text-center text-xs"
        style={{
          backgroundColor: 'var(--sf-surface)',
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-muted)',
        }}
      >
        Generate a study note to see an automatic, typo-free flow diagram of your material.
      </div>
    );
  }

  return (
    <div
      className="rounded-xl border overflow-hidden"
      style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)' }}
    >
      <div
        className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 shrink-0" style={{ color: 'var(--sf-accent)' }} />
          <h3 className="text-sm font-semibold truncate" style={{ color: 'var(--sf-ink)' }}>
            {diagram.title || 'Concept Flow Diagram'}
          </h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {steps.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setStepperOpen((prev) => !prev);
                setStepIdx(0);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0"
              style={{
                backgroundColor: stepperOpen ? 'var(--sf-accent)' : 'var(--sf-elevated)',
                color: stepperOpen ? 'var(--sf-accent-ink)' : 'var(--sf-ink)',
                borderColor: stepperOpen ? 'var(--sf-accent)' : 'var(--sf-border)',
              }}
            >
              <Play className="w-3 h-3" />
              {stepperOpen ? 'Hide Walkthrough' : 'Step-by-Step'}
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0"
            style={{
              backgroundColor: 'var(--sf-elevated)',
              color: 'var(--sf-ink)',
              borderColor: 'var(--sf-border)',
            }}
          >
            <Download className="w-3 h-3" />
            Save SVG
          </button>
        </div>
      </div>

      {/* Deterministic XSS-safe SVG diagram */}
      <div className="p-3 overflow-x-auto" style={{ backgroundColor: 'var(--sf-elevated)' }}>
        <svg
          id="sf-concept-diagram-svg"
          viewBox={`0 0 ${layout.totalW} ${layout.totalH}`}
          className="w-full h-auto min-w-[460px]"
          role="img"
          aria-label={diagram.title || 'Structured concept diagram'}
        >
          <defs>
            <marker id="sf-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--sf-accent)" />
            </marker>
            <marker id="sf-arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--sf-muted)" />
            </marker>
          </defs>

          <text
            x="20"
            y="26"
            fontSize="13"
            fontWeight="700"
            fill="var(--sf-ink)"
            fontFamily="var(--sf-display-font)"
          >
            {diagram.title}
          </text>

          {/* Zone containers */}
          {layout.zoneBoxes.map((z) => (
            <g key={z.id}>
              <rect
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                rx={10}
                fill="var(--sf-surface)"
                stroke="var(--sf-border)"
                strokeWidth="1"
              />
              <text
                x={z.x + 14}
                y={z.y + 22}
                fontSize="10.5"
                fontWeight="700"
                fill="var(--sf-accent)"
                fontFamily="var(--sf-sans)"
              >
                {z.label}
              </text>
            </g>
          ))}

          {/* Directional connections */}
          {(diagram.connections || []).map((c, idx) => {
            const from = layout.nodePos.get(c.from);
            const to = layout.nodePos.get(c.to);
            if (!from || !to) return null;
            const sameZone = from.zoneId === to.zoneId;
            const x1 = sameZone ? from.x + from.w / 2 : from.x + from.w;
            const y1 = sameZone ? from.y + from.h : from.y + from.h / 2;
            const x2 = sameZone ? to.x + to.w / 2 : to.x;
            const y2 = sameZone ? to.y : to.y + to.h / 2;
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const isHighlighted = activeNodeId && (c.from === activeNodeId || c.to === activeNodeId);
            return (
              <g key={`${c.from}-${c.to}-${idx}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isHighlighted ? 'var(--sf-accent)' : 'var(--sf-muted)'}
                  strokeWidth={isHighlighted ? 2 : 1.25}
                  strokeOpacity={activeNodeId && !isHighlighted ? 0.3 : 0.85}
                  markerEnd={isHighlighted ? 'url(#sf-arrow)' : 'url(#sf-arrow-muted)'}
                />
                {c.label && (
                  <g>
                    <rect
                      x={mx - Math.min(60, c.label.length * 3.1 + 8)}
                      y={my - 9}
                      width={Math.min(120, c.label.length * 6.2 + 16)}
                      height={16}
                      rx={4}
                      fill="var(--sf-elevated)"
                      stroke="var(--sf-border)"
                      strokeWidth="0.75"
                    />
                    <text
                      x={mx}
                      y={my + 2.5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fill="var(--sf-muted)"
                      fontFamily="var(--sf-sans)"
                    >
                      {c.label.slice(0, 18)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {Array.from(layout.nodePos.entries()).map(([id, node]) => {
            const isActive = activeNodeId === id;
            const isDimmed = Boolean(activeNodeId && !isActive);
            return (
              <g key={id} opacity={isDimmed ? 0.45 : 1}>
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.w}
                  height={node.h}
                  rx={8}
                  fill={isActive ? 'var(--sf-accent-tint)' : 'var(--sf-elevated)'}
                  stroke={isActive ? 'var(--sf-accent)' : 'var(--sf-border)'}
                  strokeWidth={isActive ? 2 : 1}
                />
                <text
                  x={node.x + 12}
                  y={node.y + 24}
                  fontSize="11.5"
                  fontWeight="700"
                  fill="var(--sf-ink)"
                  fontFamily="var(--sf-sans)"
                >
                  {node.title.slice(0, 26)}
                </text>
                <text
                  x={node.x + 12}
                  y={node.y + 42}
                  fontSize="10"
                  fill="var(--sf-muted)"
                  fontFamily="var(--sf-sans)"
                >
                  {node.subtitle.slice(0, 34)}
                </text>
                {node.subtitle.length > 34 && (
                  <text
                    x={node.x + 12}
                    y={node.y + 55}
                    fontSize="10"
                    fill="var(--sf-muted)"
                    fontFamily="var(--sf-sans)"
                  >
                    {node.subtitle.slice(34, 68)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Step-by-Step Interactive Walkthrough Controller */}
      {stepperOpen && activeStep && (
        <div
          className="px-4 py-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--sf-accent-tint)', borderColor: 'var(--sf-border)' }}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="text-[11px] font-mono font-semibold" style={{ color: 'var(--sf-accent)' }}>
              Step {stepIdx + 1} of {steps.length}
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--sf-ink)' }}>
              {activeStep.explanation}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              disabled={stepIdx === 0}
              className="p-1.5 rounded-lg border disabled:opacity-40"
              style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              aria-label="Previous step"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
              disabled={stepIdx >= steps.length - 1}
              className="p-1.5 rounded-lg border disabled:opacity-40"
              style={{ backgroundColor: 'var(--sf-elevated)', borderColor: 'var(--sf-border)', color: 'var(--sf-ink)' }}
              aria-label="Next step"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
