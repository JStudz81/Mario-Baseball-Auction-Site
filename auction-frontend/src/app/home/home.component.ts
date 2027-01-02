import { Component, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DataService, HomeSummary, Manager, Player, StandingRow, StandingsDivision, Trade } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';
import { TwitchPlayerComponent } from '../twitch-player/twitch-player.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TwitchPlayerComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent {
  summary = signal<HomeSummary | null>(null);
  managers = signal<Manager[]>([]);
  rosterPlayers = signal<Player[]>([]);
  trades = signal<Trade[]>([]);
  loadError = signal('');
  actionError = signal('');
  actionSuccess = signal('');
  importing = signal(false);
  tradeError = signal('');
  tradeSuccess = signal('');
  fromManagerId = signal('');
  toManagerId = signal('');
  playerId = signal('');
  note = signal('');
  currentUser: AuthService['currentUser'];

  constructor(
    private dataService: DataService,
    public authService: AuthService,
    public leagueSeason: LeagueSeasonService,
    private realtimeService: RealtimeService
  ) {
    this.currentUser = this.authService.currentUser;
    effect(() => {
      this.leagueSeason.contextKey();
      this.realtimeService.revision();
      this.authService.currentUser();
      untracked(() => this.reload());
    });
  }

  reload(): void {
    const league = this.leagueSeason.selectedLeague();
    const season = this.leagueSeason.selectedSeason();
    const managerName = this.currentUser()?.username || null;

    this.dataService.getHomeSummary(league, season, managerName).subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.trades.set(summary.trades || []);
        this.loadError.set('');
      },
      error: () => this.loadError.set('Could not load the home page. Start the auction server and refresh.'),
    });

    this.dataService.getManagersByLeague(league, season).subscribe({
      next: (managers) => this.managers.set(managers || []),
    });

    this.dataService.getTrades(league, season).subscribe({
      next: (trades) => this.trades.set(trades || []),
    });
  }

  onFromManagerChange(managerId: string): void {
    this.fromManagerId.set(managerId);
    this.playerId.set('');
    const manager = this.managers().find((item) => item.id === managerId);
    if (!manager) {
      this.rosterPlayers.set([]);
      return;
    }
    this.dataService.getRoster(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      manager.name
    ).subscribe({
      next: (result) => this.rosterPlayers.set((result.players || []).filter((player) => player.locked)),
    });
  }

  standings(): StandingRow[] {
    return this.summary()?.standings || [];
  }

  standingsDivisions(): StandingsDivision[] {
    return this.summary()?.standings_divisions || [];
  }

  canImportStandings(): boolean {
    return Boolean(this.currentUser()?.is_admin) && !this.leagueSeason.isCurrentSeason();
  }

  onStandingsFile(event: Event, input: HTMLInputElement): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    const league = this.leagueSeason.selectedLeague();
    const season = this.leagueSeason.selectedSeason();
    if (!window.confirm(`Import ${file.name} as the ${season} standings and scores? This replaces any standings already saved for that season.`)) {
      return;
    }

    this.importing.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.dataService.importSeasonArchive(league, season, file).subscribe({
      next: (result) => {
        this.importing.set(false);
        this.actionSuccess.set(
          `Imported standings for ${result.division_count || 0} divisions and ${result.regular_game_count || 0} regular-season games.`
        );
        this.realtimeService.bump();
        this.reload();
      },
      error: (error) => {
        this.importing.set(false);
        this.actionError.set(error?.error?.error || 'Could not import that standings workbook.');
      },
    });
  }

  teamLabel(row: StandingRow): string {
    return row.team || row.name;
  }

  recordLabel(row: StandingRow): string {
    return row.ties ? `${row.wins}-${row.losses}-${row.ties}` : `${row.wins}-${row.losses}`;
  }

  runDiffLabel(row: StandingRow): string {
    return row.run_diff > 0 ? `+${row.run_diff}` : String(row.run_diff);
  }

  recordTrade(): void {
    this.tradeError.set('');
    this.tradeSuccess.set('');
    if (!this.fromManagerId() || !this.toManagerId() || !this.playerId()) {
      this.tradeError.set('Choose both teams and a locked player.');
      return;
    }
    this.dataService.recordTrade({
      league_id: this.leagueSeason.selectedLeague(),
      season_id: this.leagueSeason.selectedSeason(),
      from_manager_id: this.fromManagerId(),
      to_manager_id: this.toManagerId(),
      player_id: this.playerId(),
      note: this.note(),
    }).subscribe({
      next: () => {
        this.tradeSuccess.set('Trade recorded. Rosters were updated.');
        this.playerId.set('');
        this.note.set('');
        this.reload();
        this.onFromManagerChange(this.fromManagerId());
      },
      error: (error) => this.tradeError.set(error?.error?.error || 'Could not record that trade.'),
    });
  }
}
