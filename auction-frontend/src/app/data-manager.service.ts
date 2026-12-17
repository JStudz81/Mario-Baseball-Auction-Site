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
  manager_id: number;
  team_name: string;
  amount: number;
}

export interface Manager {
  id: number;
  name: string;
}

@Injectable({
  providedIn: 'root',
})
export class DataService {
  private apiUrl = 'http://localhost:3000';

  private playersSubject = new BehaviorSubject<Player[]>([]);
  private budgetSubject = new BehaviorSubject<BudgetItem[]>([]);
  private managersSubject = new BehaviorSubject<Manager[]>([]);
  private leaguesSubject = new BehaviorSubject<any[]>([]);

  constructor(private http: HttpClient) {}

  getPlayers(): Observable<Player[]> {
    return this.http.get<Player[]>(this.apiUrl + '/players').pipe(
      tap(players => this.playersSubject.next(players))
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
