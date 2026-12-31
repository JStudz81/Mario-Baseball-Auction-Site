import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LeagueSeasonService } from './league-season.service';

@Injectable({
  providedIn: 'root'
})
export class BidService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient, private leagueSeason: LeagueSeasonService) {}

  resetBids(): Observable<any> {
    const league = this.leagueSeason.selectedLeague();
    const season = this.leagueSeason.selectedSeason();
    return this.http.post(
      `${this.apiUrl}/api/reset-bids?league=${encodeURIComponent(league)}&season=${encodeURIComponent(season)}`,
      { league_id: league, season_id: season }
    );
  }
}
