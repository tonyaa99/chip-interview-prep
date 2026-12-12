import { BaseEdge, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import type { Route } from "./routing";

/** A stepped wire that follows the track chosen by `routeEdges` (passed in the edge's `data`). */
export function RoutedEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, data }: EdgeProps) {
  const route = data as Route | undefined;
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 6,
    offset: route?.offset ?? 20,
    ...(route?.centerX !== undefined ? { centerX: route.centerX } : {}),
  });
  return <BaseEdge id={id} path={path} {...(style ? { style } : {})} interactionWidth={14} />;
}
