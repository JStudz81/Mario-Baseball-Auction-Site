// data-manager.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, tap } from 'rxjs';

export interface Player {
  id: number;
  name: string;
  code: string;
  number: number;
  image: string;
  bidder: string | null;
  amount: number;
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

  private apiUrl = 'http://localhost:3000';

  private playersSubject = new BehaviorSubject<Player[]>(this.mockPlayers); // Load mock data by default
  private budgetSubject = new BehaviorSubject<BudgetItem[]>([]);
  private managersSubject = new BehaviorSubject<Manager[]>([]);
  private leaguesSubject = new BehaviorSubject<any[]>([]);

  constructor(private http: HttpClient) {}

  getPlayers(): Observable<Player[]> {
    return this.http.get<Player[]>(this.apiUrl + '/players').pipe(
      tap(players => {
        // Only update if API returns valid data, otherwise keep mock data
        if (players && players.length > 0) {
          this.playersSubject.next(players);
        } else {
          console.warn('API returned empty or invalid player list, keeping mock data');
        }
      })
    );
  }

  getBudget(): Observable<BudgetItem[]> {
    return this.http.get<BudgetItem[]>(this.apiUrl + '/budget').pipe(
      tap(budgets => this.budgetSubject.next(budgets))
    );
  }

  getLeagues(): Observable<any[]> {
    return this.http.get<any[]>(this.apiUrl + '/leagues').pipe(
      tap(leagues => this.leaguesSubject.next(leagues))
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
