import { Injectable, computed, effect, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export interface League {
  id: string;
  label: string;
}

export interface Season {
  id: string;
  label: string;
  is_current: number | boolean;
}

const LEAGUE_KEY = 'msb_selected_league';
const SEASON_KEY = 'msb_selected_season';

@Injectable({ providedIn: 'root' })
export class LeagueSeasonService {
  readonly leagues = signal<League[]>([]);
  readonly seasons = signal<Season[]>([]);
  readonly selectedLeague = signal(sessionStorage.getItem(LEAGUE_KEY) || 'Main');
  readonly selectedSeason = signal(sessionStorage.getItem(SEASON_KEY) || '2027');
  readonly ready = signal(false);
  readonly contextKey = computed(() => `${this.selectedLeague()}::${this.selectedSeason()}`);
  readonly isCurrentSeason = computed(() => {
    const selected = this.selectedSeason();
    const match = this.seasons().find((season) => season.id === selected);
    return Boolean(match?.is_current);
  });

  private apiUrl = environment.apiUrl;
  private initializedForUser: string | null = null;

  constructor(private http: HttpClient, private authService: AuthService) {
    this.loadOptions();

    effect(() => {
      const user = this.authService.currentUser();
      const username = user?.username || null;
      if (!user || this.initializedForUser === username) {
        return;
      }
      this.initializedForUser = username;
      if (!sessionStorage.getItem(LEAGUE_KEY) && user.league) {
        this.selectLeague(user.league);
      }
    });
  }

  selectLeague(leagueId: string): void {
    if (!leagueId) {
      return;
    }
    this.selectedLeague.set(leagueId);
    sessionStorage.setItem(LEAGUE_KEY, leagueId);
  }

  selectSeason(seasonId: string): void {
    if (!seasonId) {
      return;
    }
    this.selectedSeason.set(seasonId);
    sessionStorage.setItem(SEASON_KEY, seasonId);
  }

  private loadOptions(): void {
    this.http.get<League[]>(`${this.apiUrl}/leagues`).subscribe({
      next: (leagues) => {
        this.leagues.set(leagues || []);
        if (leagues.length && !leagues.some((league) => league.id === this.selectedLeague())) {
          this.selectLeague(leagues[0].id);
        }
        this.ready.set(true);
      },
      error: () => this.ready.set(true),
    });

    this.http.get<Season[]>(`${this.apiUrl}/seasons`).subscribe({
      next: (seasons) => {
        this.seasons.set(seasons || []);
        const current = seasons.find((season) => season.is_current) || seasons[0];
        if (current && !sessionStorage.getItem(SEASON_KEY)) {
          this.selectSeason(current.id);
        } else if (seasons.length && !seasons.some((season) => season.id === this.selectedSeason())) {
          this.selectSeason(current?.id || seasons[0].id);
        }
      },
    });
  }
}
