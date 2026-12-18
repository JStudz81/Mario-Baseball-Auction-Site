import { ManagerModel as Manager } from './manager.model';

/** League configuration */
export interface LeagueModel {
  id: string;
  name: string;
  slug?: string;
  status: 'active' | 'completed' | 'paused';
  player_freeze_round?: number;
  rounds_completed?: number;
  createdAt: Date;
}

/** League with manager assignments */
export interface LeagueWithManagers extends LeagueModel {
  managers: Manager[];
}

/** League creation payload */
export type LeagueCreatePayload = {
  name: string;
  player_count_per_team?: number;
};