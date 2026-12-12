import { BaseEdge, Position, type EdgeProps } from "@xyflow/react";
import { wirePath, wirePoints, type Route } from "./routing";

/** A wire with clean round corners, following the track chosen by `routeEdges` (passed in the edge's `data`). */
export function RoutedEdge({ id, sourceX, sourceY, targetX, targetY, targetPosition, style, data }: EdgeProps) {
  const route = data as Route | undefined;
  const path = wirePath(
    wirePoints(
      { sx: sourceX, sy: sourceY, tx: targetX, ty: targetY, targetSide: targetPosition === Position.Bottom ? "bottom" : "left" },
      route,
    ),
  );
  return <BaseEdge id={id} path={path} {...(style ? { style } : {})} interactionWidth={14} />;
}
