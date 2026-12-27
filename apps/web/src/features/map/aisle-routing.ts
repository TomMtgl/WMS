import type { WarehouseMapDto, WarehouseMapRackDto } from '@wms/shared';

export type RoutePoint = { x: number; y: number };

export type RouteWaypoint = {
  sequence: number;
  x: number;
  y: number;
  storageUnitId: string;
  rackCode: string;
};

export type AisleRouteResult = {
  points: RoutePoint[];
  svgPath: string;
  start: RoutePoint | null;
  waypoints: RouteWaypoint[];
};

const LANE_OFFSET = 8; // Separation in pixels between forward and return lanes

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

function getSegmentDirection(p1: RoutePoint, p2: RoutePoint): Direction | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? 'RIGHT' : 'LEFT';
  }
  if (Math.abs(dy) > Math.abs(dx)) {
    return dy > 0 ? 'DOWN' : 'UP';
  }
  return null;
}

/**
 * Calculates a strictly aisle-constrained navigation path through warehouse corridors.
 * Operators walk exclusively along aisle centerlines and cross-corridors.
 *
 * Outbound and return lanes inside the same aisle are physically separated by 16px
 * (drive on the right side of corridor direction), so ida and vuelta lines NEVER overlap.
 */
export function computeAisleRoute(
  map: WarehouseMapDto,
  stops: Array<{ sequence: number; storageUnitId: string }>,
): AisleRouteResult | null {
  if (!map || !stops.length) return null;

  // Filter valid placed racks
  const rackMap = new Map<string, WarehouseMapRackDto>();
  for (const r of map.racks) {
    if (r.mapX != null && r.mapY != null) {
      rackMap.set(r.id, r);
    }
  }

  const validStops = stops.filter((s) => rackMap.has(s.storageUnitId));
  if (!validStops.length) return null;

  const aisleMap = new Map(map.aisles.map((a) => [a.id, a]));

  // Determine effective orientation from geometry so wide aisles always route horizontally
  const isHorizontal = (a: WarehouseMapDto['aisles'][number]) =>
    a.mapW !== a.mapH ? a.mapW > a.mapH : a.orientation === 'HORIZONTAL';

  const hAisles = map.aisles.filter(
    (a) => isHorizontal(a) && a.mapX != null && a.mapY != null,
  );
  const vAisles = map.aisles.filter(
    (a) => !isHorizontal(a) && a.mapX != null && a.mapY != null,
  );

  // Cross-corridor Y coordinate (defaults to horizontal aisle center, or bottom of vertical aisles)
  let crossY = 510;
  if (hAisles.length > 0) {
    crossY = (hAisles[0].mapY ?? 480) + hAisles[0].mapH / 2;
  } else if (vAisles.length > 0) {
    const maxBottom = Math.max(
      ...vAisles.map((a) => (a.mapY ?? 0) + a.mapH),
    );
    crossY = Math.min(map.mapHeight - 20, maxBottom + 20);
  }

  // Helper to get pick position on the aisle centerline for a given rack
  function getPickLocation(rack: WarehouseMapRackDto): {
    point: RoutePoint;
    aisleId: string;
    isVertical: boolean;
  } {
    const aisle = aisleMap.get(rack.aisleId);
    if (!aisle || aisle.mapX == null || aisle.mapY == null) {
      return {
        point: {
          x: (rack.mapX ?? 0) + rack.mapW / 2,
          y: (rack.mapY ?? 0) + rack.mapH / 2,
        },
        aisleId: rack.aisleId,
        isVertical: true,
      };
    }

    if (isHorizontal(aisle)) {
      const yWalk = aisle.mapY + aisle.mapH / 2;
      const xCenter = (rack.mapX ?? aisle.mapX) + rack.mapW / 2;
      const xClamped = Math.max(
        aisle.mapX + 20,
        Math.min(aisle.mapX + aisle.mapW - 20, xCenter),
      );
      return {
        point: { x: xClamped, y: yWalk },
        aisleId: aisle.id,
        isVertical: false,
      };
    }

    // Vertical aisle
    const xWalk = aisle.mapX + aisle.mapW / 2;
    const yCenter = (rack.mapY ?? aisle.mapY) + rack.mapH / 2;
    const yClamped = Math.max(
      aisle.mapY + 20,
      Math.min(aisle.mapY + aisle.mapH - 20, yCenter),
    );
    return {
      point: { x: xWalk, y: yClamped },
      aisleId: aisle.id,
      isVertical: true,
    };
  }

  const waypoints: RouteWaypoint[] = [];
  const rawCenterline: RoutePoint[] = [];

  // Build corridor graph from placed aisles so routes never cut through racks
  const placedAisles = map.aisles.filter(
    (a) => a.mapX != null && a.mapY != null,
  );

  function projectToAisle(
    p: RoutePoint,
    a: (typeof placedAisles)[number],
  ): RoutePoint {
    const ax = a.mapX!;
    const ay = a.mapY!;
    if (isHorizontal(a)) {
      return {
        x: Math.max(ax, Math.min(ax + a.mapW, p.x)),
        y: ay + a.mapH / 2,
      };
    }
    return {
      x: ax + a.mapW / 2,
      y: Math.max(ay, Math.min(ay + a.mapH, p.y)),
    };
  }

  function findAislePath(from: RoutePoint, to: RoutePoint): RoutePoint[] {
    if (placedAisles.length === 0) {
      return [from, { x: from.x, y: crossY }, { x: to.x, y: crossY }, to];
    }

    // Nodes: 0 = from, 1 = to, 2..N = aisle intersections + projections
    const nodes: RoutePoint[] = [from, to];
    const aisleNodes = new Map<string, number[]>();
    for (const a of placedAisles) aisleNodes.set(a.id, []);

    const TOL = 24;
    for (const v of vAisles) {
      const vx = v.mapX! + v.mapW / 2;
      const vy1 = v.mapY! - TOL;
      const vy2 = v.mapY! + v.mapH + TOL;
      for (const h of hAisles) {
        const hy = h.mapY! + h.mapH / 2;
        const hx1 = h.mapX! - TOL;
        const hx2 = h.mapX! + h.mapW + TOL;
        const hy1 = h.mapY! - TOL;
        const hy2 = h.mapY! + h.mapH + TOL;
        if (vx >= hx1 && vx <= hx2 && vy2 >= hy1 && vy1 <= hy2) {
          const idx = nodes.length;
          nodes.push({ x: vx, y: hy });
          aisleNodes.get(v.id)!.push(idx);
          aisleNodes.get(h.id)!.push(idx);
        }
      }
    }

    // Attach `from` and `to` to their nearest aisle(s)
    function attachPoint(ptIdx: number, pt: RoutePoint) {
      let bestAisle = placedAisles[0];
      let bestProj = projectToAisle(pt, bestAisle);
      let bestDist = Math.hypot(pt.x - bestProj.x, pt.y - bestProj.y);
      for (const a of placedAisles) {
        const proj = projectToAisle(pt, a);
        const d = Math.hypot(pt.x - proj.x, pt.y - proj.y);
        if (d < bestDist) {
          bestDist = d;
          bestAisle = a;
          bestProj = proj;
        }
      }
      if (bestDist <= 2) {
        aisleNodes.get(bestAisle.id)!.push(ptIdx);
      } else {
        const elbow: RoutePoint = isHorizontal(bestAisle)
          ? { x: pt.x, y: bestProj.y }
          : { x: bestProj.x, y: pt.y };
        const elbowIdx = nodes.length;
        nodes.push(elbow);
        const projIdx = nodes.length;
        nodes.push(bestProj);
        aisleNodes.get(bestAisle.id)!.push(projIdx);
        const d1 = Math.hypot(pt.x - elbow.x, pt.y - elbow.y);
        const d2 = Math.hypot(elbow.x - bestProj.x, elbow.y - bestProj.y);
        edges[ptIdx].push({ to: elbowIdx, w: d1 });
        edges[elbowIdx] = [
          { to: ptIdx, w: d1 },
          { to: projIdx, w: d2 },
        ];
        edges[projIdx] = [{ to: elbowIdx, w: d2 }];
      }
    }

    const edges: Array<Array<{ to: number; w: number }>> = Array.from(
      { length: nodes.length + 4 },
      () => [],
    );

    attachPoint(0, from);
    attachPoint(1, to);

    // Connect nodes along the same aisle
    for (const a of placedAisles) {
      const idxs = aisleNodes.get(a.id)!;
      if (idxs.length < 2) continue;
      idxs.sort((i, j) =>
        isHorizontal(a)
          ? nodes[i].x - nodes[j].x
          : nodes[i].y - nodes[j].y,
      );
      for (let k = 0; k < idxs.length - 1; k++) {
        const u = idxs[k];
        const v = idxs[k + 1];
        const w = Math.hypot(nodes[u].x - nodes[v].x, nodes[u].y - nodes[v].y);
        edges[u].push({ to: v, w });
        edges[v].push({ to: u, w });
      }
    }

    // Dijkstra from 0 to 1
    const dist = new Array(nodes.length).fill(Infinity);
    const prev = new Array(nodes.length).fill(-1);
    const visited = new Array(nodes.length).fill(false);
    dist[0] = 0;

    for (let step = 0; step < nodes.length; step++) {
      let u = -1;
      for (let i = 0; i < nodes.length; i++) {
        if (!visited[i] && (u === -1 || dist[i] < dist[u])) u = i;
      }
      if (u === -1 || dist[u] === Infinity || u === 1) break;
      visited[u] = true;
      for (const e of edges[u]) {
        const nd = dist[u] + e.w;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prev[e.to] = u;
        }
      }
    }

    if (dist[1] === Infinity) {
      return [from, { x: from.x, y: crossY }, { x: to.x, y: crossY }, to];
    }

    const path: RoutePoint[] = [];
    for (let cur = 1; cur !== -1; cur = prev[cur]) {
      path.push(nodes[cur]);
    }
    path.reverse();
    return path;
  }

  const startPoint: RoutePoint | null =
    map.entranceX != null && map.entranceY != null
      ? { x: map.entranceX, y: map.entranceY }
      : null;

  let prevPoint: RoutePoint | null = startPoint;
  if (startPoint) {
    rawCenterline.push(startPoint);
  }

  for (const stop of validStops) {
    const rack = rackMap.get(stop.storageUnitId)!;
    const currentLoc = getPickLocation(rack);

    waypoints.push({
      sequence: stop.sequence,
      x: currentLoc.point.x,
      y: currentLoc.point.y,
      storageUnitId: rack.id,
      rackCode: rack.code,
    });

    if (prevPoint) {
      const segmentPath = findAislePath(prevPoint, currentLoc.point);
      for (let i = 1; i < segmentPath.length; i++) {
        rawCenterline.push(segmentPath[i]);
      }
    } else {
      rawCenterline.push(currentLoc.point);
    }

    prevPoint = currentLoc.point;
  }

  // Return to entrance to complete the full circuit
  if (startPoint && prevPoint) {
    const returnPath = findAislePath(prevPoint, startPoint);
    for (let i = 1; i < returnPath.length; i++) {
      rawCenterline.push(returnPath[i]);
    }
  }

  // Deduplicate consecutive identical points on centerline
  const centerPoints: RoutePoint[] = [];
  for (const p of rawCenterline) {
    const last = centerPoints[centerPoints.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 2) {
      centerPoints.push(p);
    }
  }

  if (centerPoints.length < 2) return null;

  // Separate forward and return lanes with directional offset
  const separatedPath = buildSeparatedLanesPath(centerPoints, LANE_OFFSET, 12);

  return {
    points: centerPoints,
    svgPath: separatedPath,
    start: startPoint,
    waypoints,
  };
}

/**
 * Transforms an orthogonal centerline path into separated parallel lanes (16px apart)
 * so outbound and return trips along the same aisle or corridor never overlap.
 */
function buildSeparatedLanesPath(
  centerPoints: RoutePoint[],
  offset = LANE_OFFSET,
  cornerR = 12,
): string {
  if (centerPoints.length < 2) return '';

  type Segment = {
    p1: RoutePoint;
    p2: RoutePoint;
    dir: Direction;
    // Shifted endpoints
    s1: RoutePoint;
    s2: RoutePoint;
  };

  const segments: Segment[] = [];

  for (let i = 0; i < centerPoints.length - 1; i += 1) {
    const p1 = centerPoints[i];
    const p2 = centerPoints[i + 1];
    const dir = getSegmentDirection(p1, p2);
    if (!dir) continue;

    let ox = 0;
    let oy = 0;

    switch (dir) {
      case 'UP':
        ox = +offset; // Right lane when walking up
        break;
      case 'DOWN':
        ox = -offset; // Left lane when walking down
        break;
      case 'RIGHT':
        oy = +offset; // Bottom lane when walking right
        break;
      case 'LEFT':
        oy = -offset; // Top lane when walking left
        break;
    }

    segments.push({
      p1,
      p2,
      dir,
      s1: { x: p1.x + ox, y: p1.y + oy },
      s2: { x: p2.x + ox, y: p2.y + oy },
    });
  }

  if (!segments.length) return '';

  // Adapt U-turn lane sides to the approach direction so entry/exit never cross
  for (let i = 1; i < segments.length - 1; i += 1) {
    const prev = segments[i - 1];
    const seg = segments[i];
    const next = segments[i + 1];
    const isUTurn =
      (seg.dir === 'UP' && next.dir === 'DOWN') ||
      (seg.dir === 'DOWN' && next.dir === 'UP') ||
      (seg.dir === 'LEFT' && next.dir === 'RIGHT') ||
      (seg.dir === 'RIGHT' && next.dir === 'LEFT');
    if (!isUTurn) continue;

    if (
      (seg.dir === 'UP' || seg.dir === 'DOWN') &&
      (prev.dir === 'LEFT' || prev.dir === 'RIGHT')
    ) {
      const enterOx = prev.dir === 'RIGHT' ? -offset : +offset;
      const exitOx = -enterOx;
      seg.s1 = { x: seg.p1.x + enterOx, y: seg.p1.y };
      seg.s2 = { x: seg.p2.x + enterOx, y: seg.p2.y };
      next.s1 = { x: next.p1.x + exitOx, y: next.p1.y };
      next.s2 = { x: next.p2.x + exitOx, y: next.p2.y };
    } else if (
      (seg.dir === 'LEFT' || seg.dir === 'RIGHT') &&
      (prev.dir === 'UP' || prev.dir === 'DOWN')
    ) {
      const enterOy = prev.dir === 'DOWN' ? -offset : +offset;
      const exitOy = -enterOy;
      seg.s1 = { x: seg.p1.x, y: seg.p1.y + enterOy };
      seg.s2 = { x: seg.p2.x, y: seg.p2.y + enterOy };
      next.s1 = { x: next.p1.x, y: next.p1.y + exitOy };
      next.s2 = { x: next.p2.x, y: next.p2.y + exitOy };
    }
  }

  // Build SVG path by connecting offset segments and handling turns
  let d = `M ${segments[0].s1.x.toFixed(1)} ${segments[0].s1.y.toFixed(1)}`;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const nextSeg = segments[i + 1];

    if (!nextSeg) {
      // Last segment endpoint
      d += ` L ${seg.s2.x.toFixed(1)} ${seg.s2.y.toFixed(1)}`;
      break;
    }

    const isUTurn =
      (seg.dir === 'UP' && nextSeg.dir === 'DOWN') ||
      (seg.dir === 'DOWN' && nextSeg.dir === 'UP') ||
      (seg.dir === 'LEFT' && nextSeg.dir === 'RIGHT') ||
      (seg.dir === 'RIGHT' && nextSeg.dir === 'LEFT');

    if (isUTurn) {
      // 180° turn: Draw a smooth rounded U-turn cap connecting outbound and return lane
      d += ` L ${seg.s2.x.toFixed(1)} ${seg.s2.y.toFixed(1)}`;

      let capX = seg.p2.x;
      let capY = seg.p2.y;
      if (seg.dir === 'UP') capY = seg.p2.y - offset;
      else if (seg.dir === 'DOWN') capY = seg.p2.y + offset;
      else if (seg.dir === 'LEFT') capX = seg.p2.x - offset;
      else if (seg.dir === 'RIGHT') capX = seg.p2.x + offset;

      d += ` Q ${capX.toFixed(1)} ${capY.toFixed(1)} ${nextSeg.s1.x.toFixed(1)} ${nextSeg.s1.y.toFixed(1)}`;
    } else if (seg.dir === nextSeg.dir) {
      // Collinear continuation
      d += ` L ${seg.s2.x.toFixed(1)} ${seg.s2.y.toFixed(1)}`;
    } else {
      // 90° Turn between perpendicular segments:
      // Intersection of the two offset lines
      let cornerX = seg.s2.x;
      let cornerY = seg.s2.y;

      if (seg.dir === 'UP' || seg.dir === 'DOWN') {
        cornerX = seg.s2.x;
        cornerY = nextSeg.s1.y;
      } else {
        cornerX = nextSeg.s1.x;
        cornerY = seg.s2.y;
      }

      // Smooth rounded corner
      const vInX = cornerX - seg.s1.x;
      const vInY = cornerY - seg.s1.y;
      const lenIn = Math.hypot(vInX, vInY);

      const vOutX = nextSeg.s2.x - cornerX;
      const vOutY = nextSeg.s2.y - cornerY;
      const lenOut = Math.hypot(vOutX, vOutY);

      if (lenIn > 4 && lenOut > 4) {
        const r = Math.min(cornerR, lenIn / 2, lenOut / 2);
        const startX = cornerX - (vInX / lenIn) * r;
        const startY = cornerY - (vInY / lenIn) * r;
        const endX = cornerX + (vOutX / lenOut) * r;
        const endY = cornerY + (vOutY / lenOut) * r;

        d += ` L ${startX.toFixed(1)} ${startY.toFixed(1)}`;
        d += ` Q ${cornerX.toFixed(1)} ${cornerY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      } else {
        d += ` L ${cornerX.toFixed(1)} ${cornerY.toFixed(1)}`;
      }
    }
  }

  return d;
}
