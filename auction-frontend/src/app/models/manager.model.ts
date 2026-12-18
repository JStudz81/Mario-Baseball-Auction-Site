/** Manager/Team representative */
export interface ManagerModel {
  id: number;
  name: string;
  email: string;
  team?: string;
  user_id?: number;
  league_id?: string;
  color?: string;
  createdAt?: Date;
}

/** Manager for UI display */
export interface ManagerDisplay extends Partial<ManagerModel> {
  avatar?: string;
  rank?: number;
}

/** Bidder (active bidder on a player) */
export type Bidder = {
  name: string;
  team: string;
  budget_remaining: number;
};