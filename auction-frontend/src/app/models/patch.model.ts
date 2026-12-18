/** Patch notes for players */
export interface PlayerPatchModel {
  id: number;
  player_id: string;
  patch_description: string;
  is_critical?: boolean;
  createdAt: Date;
}

/** Patch filter options */
export type PatchFilter = {
  player_id?: string;
  show_critical_only?: boolean;
};

/** Patch response from API */
export interface PatchesResponse {
  patches: PlayerPatchModel[];
  count?: number;
}