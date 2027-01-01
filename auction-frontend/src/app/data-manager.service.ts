import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../environments/environment';
import type { League, Season } from './services/league-season.service';

export type { League, Season };

export interface Player {
  id: string | number;
  name: string;
  code: string;
  number?: number;
  image: string;
  bidder: string | null;
  amount: number;
  locked?: boolean;
  owner?: string | null;
  owner_id?: string | null;
  winning_amount?: number | null;
  position?: string | null;
  is_captain?: boolean;
  batting_order?: number | null;
  source?: string | null;
  holder?: string | null;
  history?: BidHistoryItem[];
  kind?: 'character' | 'stadium' | string;
  patch_description?: string | null;
}

export interface BidHistoryItem {
  id: number;
  player_id: string;
  bidder: string;
  amount: number;
  timestamp: string;
  league_id: string;
  season_id: string;
}

export interface BidResult {
  message: string;
  bid: { id: number; player_id: string; bidder: string; amount: number; league_id: string; season_id: string };
  player: Player;
  remaining: number;
  budget: number;
}

export interface BudgetItem {
  manager_id: string;
  manager_name?: string;
  team_name?: string;
  amount: number;
  season_id?: string;
  league_id?: string;
}

export interface Manager {
  id: string;
  name: string;
  team?: string;
  color?: string;
  league_id?: string;
}

export interface AuctionState {
  season_id: string;
  league_id: string;
  status: 'open' | 'locked' | string;
  nomination_enabled: boolean;
  nominated_player_id: string | null;
  nomination_ends_at: number | null;
  remaining_ms: number;
  nominated_player: Player | null;
  last_bid_at: number | null;
  bid_cooldown_remaining_ms: number;
  sold_count: number;
  remaining_count: number;
  player_count: number;
  max_character_roster: number;
  nominating_manager_id: string | null;
  nominating_manager_name: string | null;
  roster_counts: Record<string, number>;
}

export interface Trade {
  id: number;
  season_id: string;
  league_id: string;
  from_manager_id: string;
  to_manager_id: string;
  player_id: string;
  note?: string | null;
  created_at: string;
  player_name: string;
  player_image?: string;
  from_manager_name: string;
  from_team?: string;
  to_manager_name: string;
  to_team?: string;
}

export interface HomeSummary {
  auction: AuctionState;
  trades: Trade[];
  manager: {
    manager_id: string;
    manager_name: string;
    team: string;
    budget: number;
    spent: number;
    remaining: number;
    roster_count: number;
  } | null;
  schedule: {
    generated: boolean;
    current_week: number | null;
    games: ScheduleGame[];
  };
  standings: StandingRow[];
  standings_divisions?: StandingsDivision[];
  archived?: boolean;
}

export interface StandingsDivision {
  id: string;
  label: string;
  standings: StandingRow[];
  champion?: { id: string; name: string; team?: string | null } | null;
}

export interface StandingRow {
  rank: number;
  manager_id: string;
  name: string;
  team: string | null;
  wins: number;
  losses: number;
  ties: number;
  runs_for: number;
  runs_against: number;
  run_diff: number;
  games_played: number;
  win_pct: number;
  streak: string | null;
  color?: string | null;
}

export interface RosterResponse {
  manager: Manager | null;
  players: Player[];
}

export interface ScheduleTeam {
  id: string;
  name: string;
  team?: string | null;
  color?: string | null;
}

export interface ScheduleGame {
  id: number;
  week: number;
  home: ScheduleTeam;
  away: ScheduleTeam;
  home_score: number | null;
  away_score: number | null;
  has_box_score?: boolean;
}

export interface BoxScoreLine {
  roster_id: number;
  char_id: string;
  player_id: string;
  player_name: string;
  player_image: string;
  is_captain: boolean;
  at_bats: number;
  hits: number;
  singles: number;
  doubles: number;
  triples: number;
  homeruns: number;
  bunts: number;
  sac_flys: number;
  strikeouts: number;
  walks: number;
  hit_by_pitch: number;
  rbi: number;
  stolen_bases: number;
  star_hits: number;
  batting_average: string;
  was_pitcher: boolean;
  batters_faced: number;
  runs_allowed: number;
  earned_runs: number;
  walks_allowed: number;
  hits_allowed: number;
  hrs_allowed: number;
  pitches_thrown: number;
  stamina: number;
  strikeouts_pitched: number;
  star_pitches: number;
  big_plays: number;
  outs_pitched: number;
  innings_pitched: string;
}

export interface BoxScoreSide {
  batting: BoxScoreLine[];
  pitching: BoxScoreLine[];
  totals: {
    at_bats: number;
    hits: number;
    doubles: number;
    triples: number;
    homeruns: number;
    rbi: number;
    walks: number;
    strikeouts: number;
    stolen_bases: number;
    star_hits: number;
    batting_average: string;
  };
}

export interface GameBoxScore {
  league_id: string;
  season_id: string;
  game: ScheduleGame;
  rio_game_id: string | null;
  started_at: string | null;
  ended_at: string | null;
  stadium: string | null;
  away_player_name: string | null;
  home_player_name: string | null;
  innings_selected: number | null;
  innings_played: number | null;
  uploaded_at: string | null;
  away: BoxScoreSide;
  home: BoxScoreSide;
}

export interface BoxScoreUploadResult {
  schedule: LeagueSchedule;
  box_score: GameBoxScore;
}

export interface PlayerSeasonStats {
  player_id: string;
  player_name: string;
  player_image: string;
  char_id: string;
  games: number;
  at_bats: number;
  hits: number;
  singles: number;
  doubles: number;
  triples: number;
  homeruns: number;
  bunts: number;
  sac_flys: number;
  strikeouts: number;
  walks: number;
  hit_by_pitch: number;
  rbi: number;
  stolen_bases: number;
  star_hits: number;
  pitching_games: number;
  batters_faced: number;
  runs_allowed: number;
  earned_runs: number;
  walks_allowed: number;
  hits_allowed: number;
  hrs_allowed: number;
  pitches_thrown: number;
  strikeouts_pitched: number;
  star_pitches: number;
  outs_pitched: number;
  batting_average: string;
  on_base: string;
  slugging: string;
  ops: string;
  batting_average_value: number | null;
  on_base_value: number | null;
  slugging_value: number | null;
  ops_value: number | null;
  innings_pitched: string;
  era: string;
  whip: string;
  era_value: number | null;
  whip_value: number | null;
}

export interface LeaguePlayerStats {
  league_id: string;
  season_id: string;
  source?: 'box_scores' | 'archive' | string;
  games_uploaded: number;
  players: PlayerSeasonStats[];
}

export interface SeasonArchiveStatus {
  league_id: string;
  season_id: string;
  imported: boolean;
  source_name?: string | null;
  week_count?: number;
  player_count?: number;
  fantasy_team_count?: number;
  imported_at?: string | null;
  standings_imported?: boolean;
  standings_source_name?: string | null;
  division_count?: number;
  regular_game_count?: number;
  playoff_game_count?: number;
}

export interface PlayerStatGame {
  game_id: number | null;
  week: number;
  side: string;
  team: string;
  opponent: string;
  stadium: string | null;
  batting: BoxScoreLine;
  pitching: BoxScoreLine | null;
}

export interface PlayerStatsDetail {
  league_id: string;
  season_id: string;
  source?: 'box_scores' | 'archive' | string;
  player: {
    id: string;
    name: string;
    code: string;
    image: string;
  };
  totals: PlayerSeasonStats;
  games: PlayerStatGame[];
}

export interface ScheduleWeek {
  week: number;
  games: ScheduleGame[];
}

export interface LeagueSchedule {
  league_id: string;
  season_id: string;
  regular_season_games: number;
  playoff_teams: number;
  team_count: number;
  manager_count: number;
  generated: boolean;
  current_week: number | null;
  regular_season_complete?: boolean;
  has_scores?: boolean;
  scores_locked?: boolean;
  archived?: boolean;
  divisions?: Array<{ id: string; label: string; regular_weeks: number }>;
  weeks: ScheduleWeek[];
}

export interface PlayoffTeam {
  id: string;
  manager_id?: string;
  name: string;
  team?: string | null;
  color?: string | null;
  seed?: number | null;
}

export interface PlayoffStanding extends StandingRow {
  color?: string | null;
}

export interface PlayoffGame {
  id: number;
  slot: 'play_in' | 'semi_low' | 'semi_bye' | 'final' | string;
  label: string;
  home_seed: number | null;
  away_seed: number | null;
  home: PlayoffTeam | null;
  away: PlayoffTeam | null;
  home_score: number | null;
  away_score: number | null;
  ready: boolean;
  winner_id: string | null;
}

export interface PlayoffBracket {
  league_id: string;
  season_id: string;
  started: boolean;
  regular_season_generated: boolean;
  regular_season_complete: boolean;
  playoff_teams: number;
  standings: PlayoffStanding[];
  standings_divisions?: StandingsDivision[];
  seeds: PlayoffTeam[];
  missed: PlayoffTeam | null;
  games: PlayoffGame[];
  champion: PlayoffTeam | null;
  champions?: PlayoffTeam[];
  archived?: boolean;
  current_round: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class DataService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  private scope(leagueId: string, seasonId: string): string {
    return `league=${encodeURIComponent(leagueId)}&season=${encodeURIComponent(seasonId)}`;
  }

  getPlayers(leagueId = 'Main', seasonId = '2027'): Observable<Player[]> {
    return this.http.get<Player[]>(`${this.apiUrl}/players?${this.scope(leagueId, seasonId)}`).pipe(
      map((players) => (players || []).map((player) => this.normalizePlayer(player)))
    );
  }

  placeBid(playerId: string | number, amount: number, leagueId: string, seasonId: string): Observable<BidResult> {
    return this.http.post<BidResult>(`${this.apiUrl}/api/bids/place`, {
      player_id: playerId,
      amount,
      league_id: leagueId,
      season_id: seasonId,
    }).pipe(
      map((result) => ({
        ...result,
        player: this.normalizePlayer(result.player),
      }))
    );
  }

  getBudget(leagueId = 'Main', seasonId = '2027'): Observable<BudgetItem[]> {
    return this.http.get<BudgetItem[]>(`${this.apiUrl}/budget?${this.scope(leagueId, seasonId)}`);
  }

  getLeagues(): Observable<League[]> {
    return this.http.get<League[]>(`${this.apiUrl}/leagues`);
  }

  getSeasons(): Observable<Season[]> {
    return this.http.get<Season[]>(`${this.apiUrl}/seasons`);
  }

  getManagersByLeague(leagueId: string, seasonId?: string): Observable<Manager[]> {
    const season = seasonId ? `?season=${encodeURIComponent(seasonId)}` : '';
    return this.http.get<Manager[]>(`${this.apiUrl}/leagues/${encodeURIComponent(leagueId)}/managers${season}`);
  }

  getManagers(): Observable<Manager[]> {
    return this.http.get<Manager[]>(`${this.apiUrl}/managers`);
  }

  getAuctionState(leagueId: string, seasonId: string): Observable<AuctionState> {
    return this.http.get<AuctionState>(`${this.apiUrl}/api/auction-state?${this.scope(leagueId, seasonId)}`);
  }

  getHomeSummary(leagueId: string, seasonId: string, managerName?: string | null): Observable<HomeSummary> {
    const manager = managerName ? `&manager=${encodeURIComponent(managerName)}` : '';
    return this.http.get<HomeSummary>(`${this.apiUrl}/api/home?${this.scope(leagueId, seasonId)}${manager}`);
  }

  getRoster(leagueId: string, seasonId: string, managerName?: string | null): Observable<RosterResponse> {
    const manager = managerName ? `&manager=${encodeURIComponent(managerName)}` : '';
    return this.http.get<RosterResponse>(`${this.apiUrl}/api/roster?${this.scope(leagueId, seasonId)}${manager}`).pipe(
      map((result) => ({
        ...result,
        players: (result.players || []).map((player) => this.normalizePlayer(player)),
      }))
    );
  }

  getDraftResults(leagueId: string, seasonId: string): Observable<Player[]> {
    return this.http.get<Player[]>(`${this.apiUrl}/api/draft-results?${this.scope(leagueId, seasonId)}`).pipe(
      map((players) => (players || []).map((player) => this.normalizePlayer(player)))
    );
  }

  getBidHistory(leagueId: string, seasonId: string, playerId?: string | number): Observable<BidHistoryItem[]> {
    const player = playerId != null ? `&player_id=${encodeURIComponent(String(playerId))}` : '';
    return this.http.get<{ data: BidHistoryItem[] }>(
      `${this.apiUrl}/api/bids/history?${this.scope(leagueId, seasonId)}${player}`
    ).pipe(map((result) => result.data || []));
  }

  getTrades(leagueId: string, seasonId: string): Observable<Trade[]> {
    return this.http.get<Trade[]>(`${this.apiUrl}/api/trades?${this.scope(leagueId, seasonId)}`);
  }

  getSchedule(leagueId: string, seasonId: string): Observable<LeagueSchedule> {
    return this.http.get<LeagueSchedule>(`${this.apiUrl}/api/schedule?${this.scope(leagueId, seasonId)}`);
  }

  generateSchedule(leagueId: string, seasonId: string): Observable<LeagueSchedule> {
    return this.http.post<LeagueSchedule>(`${this.apiUrl}/api/schedule/generate?${this.scope(leagueId, seasonId)}`, {
      league_id: leagueId,
      season_id: seasonId,
    });
  }

  recordScheduleScore(
    leagueId: string,
    seasonId: string,
    gameId: number,
    homeScore: number,
    awayScore: number
  ): Observable<LeagueSchedule> {
    return this.http.put<LeagueSchedule>(
      `${this.apiUrl}/api/schedule/games/${gameId}/score?${this.scope(leagueId, seasonId)}`,
      { home_score: homeScore, away_score: awayScore, league_id: leagueId, season_id: seasonId }
    );
  }

  getBoxScore(leagueId: string, seasonId: string, gameId: number): Observable<GameBoxScore> {
    return this.http.get<GameBoxScore>(
      `${this.apiUrl}/api/schedule/games/${gameId}/box-score?${this.scope(leagueId, seasonId)}`
    );
  }

  uploadBoxScore(
    leagueId: string,
    seasonId: string,
    gameId: number,
    stats: unknown
  ): Observable<BoxScoreUploadResult> {
    return this.http.post<BoxScoreUploadResult>(
      `${this.apiUrl}/api/schedule/games/${gameId}/box-score?${this.scope(leagueId, seasonId)}`,
      stats
    );
  }

  getLeaguePlayerStats(leagueId: string, seasonId: string): Observable<LeaguePlayerStats> {
    return this.http.get<LeaguePlayerStats>(`${this.apiUrl}/api/stats?${this.scope(leagueId, seasonId)}`);
  }

  getSeasonArchive(leagueId: string, seasonId: string): Observable<SeasonArchiveStatus> {
    return this.http.get<SeasonArchiveStatus>(`${this.apiUrl}/api/season-archive?${this.scope(leagueId, seasonId)}`);
  }

  importSeasonArchive(leagueId: string, seasonId: string, file: File): Observable<SeasonArchiveStatus> {
    return this.http.post<SeasonArchiveStatus>(
      `${this.apiUrl}/api/season-archive?${this.scope(leagueId, seasonId)}&filename=${encodeURIComponent(file.name)}`,
      file,
      { headers: { 'Content-Type': file.type || 'application/octet-stream' } }
    );
  }

  getPlayerSeasonStats(leagueId: string, seasonId: string, playerId: string): Observable<PlayerStatsDetail> {
    return this.http.get<PlayerStatsDetail>(
      `${this.apiUrl}/api/stats/${encodeURIComponent(playerId)}?${this.scope(leagueId, seasonId)}`
    );
  }

  getPlayoffs(leagueId: string, seasonId: string): Observable<PlayoffBracket> {
    return this.http.get<PlayoffBracket>(`${this.apiUrl}/api/playoffs?${this.scope(leagueId, seasonId)}`);
  }

  startPlayoffs(leagueId: string, seasonId: string): Observable<PlayoffBracket> {
    return this.http.post<PlayoffBracket>(`${this.apiUrl}/api/playoffs/start?${this.scope(leagueId, seasonId)}`, {
      league_id: leagueId,
      season_id: seasonId,
    });
  }

  recordPlayoffScore(
    leagueId: string,
    seasonId: string,
    gameId: number,
    homeScore: number,
    awayScore: number
  ): Observable<PlayoffBracket> {
    return this.http.put<PlayoffBracket>(
      `${this.apiUrl}/api/playoffs/games/${gameId}/score?${this.scope(leagueId, seasonId)}`,
      { home_score: homeScore, away_score: awayScore, league_id: leagueId, season_id: seasonId }
    );
  }

  recordTrade(payload: {
    league_id: string;
    season_id: string;
    from_manager_id: string;
    to_manager_id: string;
    player_id: string;
    note?: string;
  }): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/api/trades`, payload);
  }

  lockPlayer(playerId: string | number, leagueId: string, seasonId: string): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/api/auction/lock-player`, {
      player_id: playerId,
      league_id: leagueId,
      season_id: seasonId,
    });
  }

  lockDraft(leagueId: string, seasonId: string): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/api/auction/lock-draft`, {
      league_id: leagueId,
      season_id: seasonId,
    });
  }

  setNominationMode(enabled: boolean, leagueId: string, seasonId: string): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/api/auction/nomination-mode`, {
      enabled,
      league_id: leagueId,
      season_id: seasonId,
    });
  }

  nominatePlayer(playerId: string | number, leagueId: string, seasonId: string, seconds = 120): Observable<AuctionState> {
    return this.http.post<AuctionState>(`${this.apiUrl}/api/auction/nominate`, {
      player_id: playerId,
      league_id: leagueId,
      season_id: seasonId,
      seconds,
    });
  }

  clearNomination(leagueId: string, seasonId: string): Observable<AuctionState> {
    return this.http.post<AuctionState>(`${this.apiUrl}/api/auction/clear-nomination`, {
      league_id: leagueId,
      season_id: seasonId,
    });
  }

  updateRosterRole(
    playerId: string | number,
    leagueId: string,
    seasonId: string,
    updates: { position?: string | null; is_captain?: boolean }
  ): Observable<unknown> {
    return this.http.patch(
      `${this.apiUrl}/api/roster/${encodeURIComponent(String(playerId))}?${this.scope(leagueId, seasonId)}`,
      updates
    );
  }

  saveRosterLineup(
    leagueId: string,
    seasonId: string,
    managerName: string,
    payload: { batting_order: Array<string | number>; positions: Record<string, string | null> }
  ): Observable<RosterResponse> {
    return this.http.put<RosterResponse>(
      `${this.apiUrl}/api/roster/lineup?${this.scope(leagueId, seasonId)}`,
      { manager: managerName, ...payload }
    ).pipe(
      map((result) => ({
        ...result,
        players: (result.players || []).map((player) => this.normalizePlayer(player)),
      }))
    );
  }

  resetDraft(leagueId: string, seasonId: string): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/api/reset-bids?${this.scope(leagueId, seasonId)}`, {
      league_id: leagueId,
      season_id: seasonId,
    });
  }

  private normalizePlayer(player: Player): Player {
    return {
      ...player,
      bidder: player.bidder ?? null,
      amount: Number(player.amount) || 0,
      image: player.image || '',
      locked: Boolean(player.locked),
      owner: player.owner ?? null,
      winning_amount: player.winning_amount == null ? null : Number(player.winning_amount),
      is_captain: Boolean(player.is_captain),
      batting_order: player.batting_order == null ? null : Number(player.batting_order),
      kind: player.kind === 'stadium' ? 'stadium' : 'character',
      patch_description: player.patch_description || null,
    };
  }
}
