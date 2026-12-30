import { Player as BackendPlayer } from '../auction/auction.component';

/** User/Auth Model */
export interface User {
  id: number;
  username: string;
  team: string;
  league: string;
  token: string;
}

/** Auth Response Types */
export interface AuthResponse {
  success: boolean;
  user?: User;
  error?: string;
  token?: string;
}

/** Player with bid information */
export type Player = BackendPlayer & {
  _score?: number; // For ranking purposes
};

/** Budget allocation for a manager */
export interface BudgetItem {
  id: number;
  manager_id: number;
  team_name: string;
  amount: number;
}

/** League structure */
export interface League {
  id: string;
  label: string;
  managers: Manager[];
  status?: 'active' | 'completed';
}

/** Manager/Team representative */
export interface Manager {
  id: number;
  name: string;
  team: string;
  color: string;
  league_id: string;
}

/** Patch notes for players */
export interface PlayerPatch {
  player_id: string;
  patch_description: string;
}

/** Bid record */
export interface Bid {
  id: number;
  player_id: number;
  bidder_id: number;
  amount: number;
  placed_at: Date;
}