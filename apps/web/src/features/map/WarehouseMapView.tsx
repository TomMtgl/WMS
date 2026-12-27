import { useEffect, useMemo, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import type {
  WarehouseMapAisleDto,
  WarehouseMapDto,
  WarehouseMapRackDto,
} from '@wms/shared';
import { computeAisleRoute } from './aisle-routing';

export type MapPlaceTarget = 'aisle' | 'rack' | 'entrance';

type Props = {
  map: WarehouseMapDto | null;
  /** Strong highlight (e.g. pick allocations) */
  highlightUnitIds?: string[];
  /** Softer mark (e.g. stock present) */
  stockUnitIds?: string[];
  selectedUnitId?: string | null;
  selectedAisleId?: string | null;
  selectedEntrance?: boolean;
  unitLabels?: Record<string, string>;
  /** Ordered pick stops to draw the aisle-constrained navigation path */
  routeStops?: Array<{ sequence: number; storageUnitId: string }>;
  /** Toggle route path visibility (default true if routeStops provided) */
  showRoute?: boolean;
  /** Whether to animate dash flow along the route (default true) */
  animatedRoute?: boolean;
  onSelectUnit?: (rack: WarehouseMapRackDto) => void;
  onSelectAisle?: (aisle: WarehouseMapAisleDto) => void;
  onSelectEntrance?: () => void;
  onPlaceAt?: (x: number, y: number) => void;
  editable?: boolean;
  onMoveUnit?: (unitId: string, x: number, y: number) => void;
  onMoveAisle?: (aisleId: string, x: number, y: number) => void;
  onMoveEntrance?: (x: number, y: number) => void;
  onResizeUnit?: (unitId: string, w: number, h: number) => void;
  onResizeAisle?: (aisleId: string, w: number, h: number) => void;
  /** Fired when a drag ends (mouseup) so the parent can persist. */
  onDragEnd?: () => void;
};

type DragState =
  | { kind: 'rack'; id: string; w: number; h: number }
  | { kind: 'aisle'; id: string; w: number; h: number }
  | { kind: 'rack-resize'; id: string; x: number; y: number }
  | { kind: 'aisle-resize'; id: string; x: number; y: number }
  | { kind: 'entrance' };

const ENTRANCE_R = 18;
const HANDLE = 14;
const MIN_SIZE = 20;

export function WarehouseMapView({
  map,
  highlightUnitIds = [],
  stockUnitIds = [],
  selectedUnitId = null,
  selectedAisleId = null,
  selectedEntrance = false,
  unitLabels = {},
  routeStops = [],
  showRoute = true,
  animatedRoute = true,
  onSelectUnit,
  onSelectAisle,
  onSelectEntrance,
  onPlaceAt,
  editable = false,
  onMoveUnit,
  onMoveAisle,
  onMoveEntrance,
  onResizeUnit,
  onResizeAisle,
  onDragEnd,
}: Props) {
  const dragRef = useRef<DragState | null>(null);

  function endDrag() {
    if (!dragRef.current) return;
    dragRef.current = null;
    onDragEnd?.();
  }

  // Clear in-progress drag if mouseup happens outside the SVG (parent persists).
  useEffect(() => {
    function onWindowUp() {
      dragRef.current = null;
    }
    window.addEventListener('mouseup', onWindowUp);
    return () => window.removeEventListener('mouseup', onWindowUp);
  }, []);

  const routeData = useMemo(() => {
    if (!showRoute || !map || !routeStops || routeStops.length === 0) return null;
    return computeAisleRoute(map, routeStops);
  }, [showRoute, map, routeStops]);

  if (!map) {
    return <div className="wh-map empty">Sin mapa</div>;
  }

  const highlight = new Set(highlightUnitIds);
  const stock = new Set(stockUnitIds);
  const placedAisles = map.aisles.filter((a) => a.mapX != null && a.mapY != null);
  const placedRacks = map.racks.filter((r) => r.mapX != null && r.mapY != null);
  const hasEntrance = map.entranceX != null && map.entranceY != null;

  function toMapCoords(
    e: ReactMouseEvent<SVGSVGElement> | MouseEvent,
    svg: SVGSVGElement,
  ) {
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * map!.mapWidth,
      y: ((e.clientY - rect.top) / rect.height) * map!.mapHeight,
    };
  }

  return (
    <div className="wh-map">
      <svg
        viewBox={`0 0 ${map.mapWidth} ${map.mapHeight}`}
        className="wh-map-svg"
        role="img"
        aria-label={`${map.warehouseCode} ${map.zoneName}`}
        onClick={(e) => {
          if (!editable || !onPlaceAt) return;
          if (
            (e.target as Element).closest(
              '.wh-rack, .wh-aisle, .wh-entrance, .wh-resize',
            )
          ) {
            return;
          }
          const { x, y } = toMapCoords(e, e.currentTarget);
          onPlaceAt(x, y);
        }}
        onMouseMove={(e) => {
          if (!editable || !dragRef.current) return;
          const drag = dragRef.current;
          const { x, y } = toMapCoords(e, e.currentTarget);
          if (drag.kind === 'entrance') {
            const nx = Math.max(0, Math.min(map.mapWidth, x));
            const ny = Math.max(0, Math.min(map.mapHeight, y));
            onMoveEntrance?.(nx, ny);
            return;
          }
          if (drag.kind === 'rack-resize') {
            const w = Math.max(
              MIN_SIZE,
              Math.min(map.mapWidth - drag.x, x - drag.x),
            );
            const h = Math.max(
              MIN_SIZE,
              Math.min(map.mapHeight - drag.y, y - drag.y),
            );
            onResizeUnit?.(drag.id, w, h);
            return;
          }
          if (drag.kind === 'aisle-resize') {
            const w = Math.max(
              MIN_SIZE,
              Math.min(map.mapWidth - drag.x, x - drag.x),
            );
            const h = Math.max(
              MIN_SIZE,
              Math.min(map.mapHeight - drag.y, y - drag.y),
            );
            onResizeAisle?.(drag.id, w, h);
            return;
          }
          const nx = Math.max(0, Math.min(map.mapWidth - drag.w, x - drag.w / 2));
          const ny = Math.max(0, Math.min(map.mapHeight - drag.h, y - drag.h / 2));
          if (drag.kind === 'rack') onMoveUnit?.(drag.id, nx, ny);
          else onMoveAisle?.(drag.id, nx, ny);
        }}
        onMouseUp={endDrag}
      >
        <defs>
          <marker
            id="wh-route-arrow"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#059669" />
          </marker>
        </defs>

        <rect
          x={0}
          y={0}
          width={map.mapWidth}
          height={map.mapHeight}
          className="wh-map-floor"
        />

        {placedAisles.map((aisle) => {
          const x = aisle.mapX ?? 0;
          const y = aisle.mapY ?? 0;
          const w = aisle.mapW;
          const h = aisle.mapH;
          const isSel = selectedAisleId === aisle.id;
          const className = [
            'wh-aisle',
            aisle.orientation === 'VERTICAL' ? 'vertical' : 'horizontal',
            isSel ? 'selected' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <g
              key={aisle.id}
              className={className}
              transform={`translate(${x}, ${y})`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectAisle?.(aisle);
              }}
              onMouseDown={(e) => {
                if (!editable || !onMoveAisle) return;
                if ((e.target as Element).closest('.wh-resize')) return;
                e.stopPropagation();
                onSelectAisle?.(aisle);
                dragRef.current = { kind: 'aisle', id: aisle.id, w, h };
              }}
            >
              <rect width={w} height={h} rx={6} />
              <text
                x={w / 2}
                y={h / 2 + 5}
                textAnchor="middle"
                className="wh-aisle-label"
              >
                {aisle.code}
              </text>
              {editable && isSel && onResizeAisle && (
                <rect
                  className="wh-resize"
                  x={w - HANDLE}
                  y={h - HANDLE}
                  width={HANDLE}
                  height={HANDLE}
                  rx={2}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    onSelectAisle?.(aisle);
                    dragRef.current = {
                      kind: 'aisle-resize',
                      id: aisle.id,
                      x,
                      y,
                    };
                  }}
                />
              )}
            </g>
          );
        })}

        {/* Aisle-constrained walking route */}
        {routeData && (
          <g className="wh-route-group">
            <path d={routeData.svgPath} className="wh-route-glow" />
            <path
              d={routeData.svgPath}
              className={`wh-route-path ${animatedRoute ? 'animated' : 'static'}`}
              markerEnd="url(#wh-route-arrow)"
            />
            {routeData.start && (
              <g
                className="wh-route-start"
                transform={`translate(${routeData.start.x}, ${routeData.start.y})`}
              >
                <circle r={12} className="wh-route-start-circle" />
                <text y={4} textAnchor="middle" className="wh-route-start-text">
                  ▶
                </text>
              </g>
            )}
            {routeData.waypoints.map((wp) => (
              <g
                key={`wp-${wp.sequence}-${wp.x}-${wp.y}`}
                className="wh-route-stop-marker"
                transform={`translate(${wp.x}, ${wp.y})`}
              >
                <circle r={11} className="wh-route-stop-bg" />
                <text y={4} textAnchor="middle" className="wh-route-stop-num">
                  {wp.sequence}
                </text>
              </g>
            ))}
          </g>
        )}

        {placedRacks.map((rack) => {
          const x = rack.mapX ?? 0;
          const y = rack.mapY ?? 0;
          const w = rack.mapW;
          const h = rack.mapH;
          const isHi = highlight.has(rack.id);
          const isSel = selectedUnitId === rack.id;
          const isStock = stock.has(rack.id);
          const label = unitLabels[rack.id];
          const className = [
            'wh-rack',
            rack.unitType === 'CANTILEVER' ? 'cantilever' : '',
            isStock && !isHi ? 'stock' : '',
            isHi ? 'highlight' : '',
            isSel ? 'selected' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <g
              key={rack.id}
              className={className}
              transform={`translate(${x}, ${y})`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectUnit?.(rack);
              }}
              onMouseDown={(e) => {
                if (!editable || !onMoveUnit) return;
                if ((e.target as Element).closest('.wh-resize')) return;
                e.stopPropagation();
                onSelectUnit?.(rack);
                dragRef.current = { kind: 'rack', id: rack.id, w, h };
              }}
            >
              <rect width={w} height={h} rx={4} />
              <text x={w / 2} y={h / 2 - 6} textAnchor="middle">
                {rack.code}
              </text>
              <text
                x={w / 2}
                y={h / 2 + 10}
                textAnchor="middle"
                className="wh-rack-sub"
              >
                {label ?? rack.aisleCode}
              </text>
              {editable && isSel && onResizeUnit && (
                <rect
                  className="wh-resize"
                  x={w - HANDLE}
                  y={h - HANDLE}
                  width={HANDLE}
                  height={HANDLE}
                  rx={2}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    onSelectUnit?.(rack);
                    dragRef.current = {
                      kind: 'rack-resize',
                      id: rack.id,
                      x,
                      y,
                    };
                  }}
                />
              )}
            </g>
          );
        })}

        {hasEntrance && (
          <g
            className={
              selectedEntrance ? 'wh-entrance selected' : 'wh-entrance'
            }
            transform={`translate(${map.entranceX}, ${map.entranceY})`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectEntrance?.();
            }}
            onMouseDown={(e) => {
              if (!editable || !onMoveEntrance) return;
              e.stopPropagation();
              onSelectEntrance?.();
              dragRef.current = { kind: 'entrance' };
            }}
          >
            <circle r={ENTRANCE_R} />
            <text y={5} textAnchor="middle" className="wh-entrance-label">
              E
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
