// data-manager.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, tap, map } from 'rxjs';
import { AuthService } from './services/auth.service';
import { environment } from '../environments/environment';

export interface Player {
  id: string | number;
  name: string;
  code: string;
  number?: number;
  image: string;
  bidder: string | null;
  amount: number;
}

export interface BidResult {
  message: string;
  bid: { id: number; player_id: string; bidder: string; amount: number; league_id: string };
  player: Player;
  remaining: number;
  budget: number;
}

export interface BudgetItem {
  manager_id: string;
  team_name?: string;
  amount: number;
}

export interface Manager {
  id: string;
  name: string;
  team?: string;
  color?: string;
  league_id?: string;
}

export interface League {
  id: string;
  label: string;
}

@Injectable({
  providedIn: 'root',
})
export class DataService {
  // Mock player data as fallback when backend is unavailable
  private mockPlayers: Player[] = [
    { id: 1, name: "Mario", code: "MARIO", number: 1, image: "", bidder: null, amount: 0 },
    { id: 2, name: "Luigi", code: "LUIGI", number: 2, image: "", bidder: null, amount: 0 },
    { id: 3, name: "Peach", code: "PEACH", number: 3, image: "", bidder: null, amount: 0 },
    { id: 4, name: "Daisy", code: "DAISY", number: 4, image: "", bidder: null, amount: 0 },
    { id: 5, name: "Yoshi", code: "YOSHI", number: 5, image: "", bidder: null, amount: 0 },
    { id: 6, name: "Wario", code: "WARIO", number: 6, image: "", bidder: null, amount: 0 },
    { id: 7, name: "Waluigi", code: "WALUIGI", number: 7, image: "", bidder: null, amount: 0 },
    { id: 8, name: "Bowser", code: "BOWSER", number: 8, image: "", bidder: null, amount: 0 },
  ];

  private apiUrl = environment.apiUrl;

  private playersSubject = new BehaviorSubject<Player[]>(this.mockPlayers); // Load mock data by default
  private budgetSubject = new BehaviorSubject<BudgetItem[]>([]);
  private managersSubject = new BehaviorSubject<Manager[]>([]);
  private leaguesSubject = new BehaviorSubject<any[]>([]);

  constructor(private http: HttpClient, private authService: AuthService) {}

  getPlayers(leagueId = 'main'): Observable<Player[]> {
    return this.http.get<Player[]>(`${this.apiUrl}/players?league=${encodeURIComponent(leagueId)}`).pipe(
      map(players => (players || []).map(player => this.normalizePlayer(player))),
      tap(players => this.playersSubject.next(players))
    );
  }

  placeBid(playerId: string | number, bidder: string, amount: number, leagueId: string): Observable<BidResult> {
    console.log(this.authService.getCurrentUser());
    
    return this.http.post<BidResult>(`${this.apiUrl}/api/bids/place`, {
      player_id: playerId,
      bidder,
      amount,
      league_id: leagueId,
      token: this.authService.getCurrentUser()?.token
    }).pipe(
      map(result => ({
        ...result,
        player: this.normalizePlayer(result.player),
      }))
    );
  }

  private normalizePlayer(player: Player): Player {
    return {
      ...player,
      bidder: player.bidder ?? null,
      amount: Number(player.amount) || 0,
      image: player.image || '',
    };
  }

  getBudget(): Observable<BudgetItem[]> {
    return this.http.get<BudgetItem[]>(this.apiUrl + '/budget').pipe(
      tap(budgets => this.budgetSubject.next(budgets))
    );
  }

  getLeagues(): Observable<League[]> {
    return this.http.get<League[]>(this.apiUrl + '/leagues').pipe(
      tap(leagues => this.leaguesSubject.next(leagues))
    );
  }

  getManagersByLeague(leagueId: string): Observable<Manager[]> {
    return this.http.get<Manager[]>(`${this.apiUrl}/leagues/${encodeURIComponent(leagueId)}/managers`).pipe(
      tap(managers => this.managersSubject.next(managers))
    );
  }

  getManagers(): Observable<Manager[]> {
    return this.http.get<Manager[]>(this.apiUrl + '/managers').pipe(
      tap(managers => this.managersSubject.next(managers))
    );
  }

  loadPlayers(players: Player[]): void {
    this.playersSubject.next(players);
  }

  setBudget(budgets: BudgetItem[]): void {
    this.budgetSubject.next(budgets);
  }

  setManagers(managers: Manager[]): void {
    this.managersSubject.next(managers);
  }

}
