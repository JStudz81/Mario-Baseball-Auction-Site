import { Player } from '../auction/auction.component';

/** Base player interface */
export interface PlayerModel extends Partial<Player> {
  id: number;
  name: string;
  code: string;
  number: number;
  image?: string;
  bidder?: string | null;
  amount?: number;
}

/** Player statistics (for future implementation) */
export interface PlayerStats {
  hits: number;
  homeRuns: number;
  battingAverage: number;
  fieldingPercentage: number;
  position: string;
  team: string;
}

/** Player search/filter criteria */
export type PlayerFilter = {
  name?: string;
  code?: string;
  number?: string;
  team?: string;
  position?: string;
};