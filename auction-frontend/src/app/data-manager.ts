// data-manager.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class DataManagerService {
  private apiUrl = 'http://localhost:3000'; // Adjust this URL based on your backend endpoint

    players: any = undefined;
  budget: any = undefined;
  leagues: any = undefined;
  managers: any = undefined;
  patches: any = undefined;

  constructor(private http: HttpClient) {}

  getBudget(): Observable<any[]> {
    if (this.budget) 
        return of(this.budget)
    return this.http.get<any[]>(this.apiUrl + "/budget");
  }

  getPlayers(): Observable<any[]> {
    if (this.players)
        return of(this.players)
    return this.http.get<any[]>(this.apiUrl + "/players");
  }

  getLeagues(): Observable<any[]> {
    if (this.leagues)
        return of(this.leagues)
    return this.http.get<any[]>(this.apiUrl + "/leagues");
  }

  getManagers(): Observable<any[]> {
    if (this.managers)
        return of(this.managers)
    return this.http.get<any[]>(this.apiUrl + "/managers");
  }

  getPatches(): Observable<any[]> {
    if (this.patches)
        return of(this.patches)
    return this.http.get<any[]>(this.apiUrl + "/patches");
  }
}