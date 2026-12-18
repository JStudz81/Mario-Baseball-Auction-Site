import { Player } from '../auction/auction.component';

/** Budget management interfaces */
export interface Budget {
  id: number;
  manager_id: number;
  team_name: string;
  initial_budget: number;
  current_bid: number;
  remaining_budget?: number;
  spent_budget?: number;
  createdAt?: Date;
}

/** Budget update payload */
export interface BudgetUpdate {
  team_name?: string;
  amount?: number;
}

/** Manager budget with player count */
export interface ManagerBudget extends Partial<Budget> {
  players_count: number;
  players?: Player[];
}