import type { ReactNode } from "react";
import type { RoutePoint } from "../../utils/offRoute";
export interface OfflineTrackMapProps {
  owner: string | null | undefined;
  route: readonly RoutePoint[];
  name: string;
  offline: boolean;
  position?: RoutePoint | null;
  recorded: readonly RoutePoint[];
  children: ReactNode;
}
