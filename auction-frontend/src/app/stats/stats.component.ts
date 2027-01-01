import { Component, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DataService, LeaguePlayerStats, PlayerSeasonStats } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

type StatsView = 'batting' | 'pitching';

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './stats.component.html',
  styleUrl: './stats.component.css',
})
export class StatsComponent {
  stats = signal<LeaguePlayerStats | null>(null);
  loadError = signal('');
  actionError = signal('');
  actionSuccess = signal('');
  loaded = signal(false);
  importing = signal(false);
  query = signal('');
  view = signal<StatsView>('batting');
  sortKey = signal('batting_average_value');
  sortDir = signal<'asc' | 'desc'>('desc');
  currentUser: AuthService['currentUser'];

  visiblePlayers = computed(() => {
    const needle = this.query().trim().toLowerCase();
    const view = this.view();
    const key = this.sortKey();
    const direction = this.sortDir() === 'asc' ? 1 : -1;
    return [...(this.stats()?.players || [])]
      .filter((player) => view === 'batting' || player.pitching_games > 0)
      .filter((player) => !needle || player.player_name.toLowerCase().includes(needle))
      .sort((left, right) => this.compare(left, right, key) * direction);
  });

  canImportArchive = computed(() =>
    Boolean(this.currentUser()?.is_admin) && !this.leagueSeason.isCurrentSeason()
  );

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
      untracked(() => this.reload());
    });
  }

  setView(view: StatsView): void {
    this.view.set(view);
    this.sortKey.set(view === 'batting' ? 'batting_average_value' : 'era_value');
    this.sortDir.set(view === 'batting' ? 'desc' : 'asc');
  }

  sortBy(key: string, defaultDir: 'asc' | 'desc' = 'desc'): void {
    if (this.sortKey() === key) {
      this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
      return;
    }
    this.sortKey.set(key);
    this.sortDir.set(defaultDir);
  }

  onArchiveFile(event: Event, input: HTMLInputElement): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    const league = this.leagueSeason.selectedLeague();
    const season = this.leagueSeason.selectedSeason();
    if (!window.confirm(`Import ${file.name} as the ${season} stats archive for Main, Fantasy, and Noob? This replaces any stats archive already saved for that season.`)) {
      return;
    }

    this.importing.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.dataService.importSeasonArchive(league, season, file).subscribe({
      next: (result) => {
        this.importing.set(false);
        this.actionSuccess.set(
          `Imported ${result.player_count || 0} characters across ${result.week_count || 0} weeks for ${result.fantasy_team_count || 0} fantasy teams.`
        );
        this.realtimeService.bump();
        this.reload();
      },
      error: (error) => {
        this.importing.set(false);
        this.actionError.set(error?.error?.error || 'Could not import that season workbook.');
      },
    });
  }

  reload(): void {
    this.dataService.getLeaguePlayerStats(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
      next: (stats) => {
        this.stats.set(stats);
        this.loaded.set(true);
        this.loadError.set('');
      },
      error: () => {
        this.loaded.set(true);
        this.loadError.set('Could not load player stats. Start the auction server and refresh.');
      },
    });
  }

  private compare(left: PlayerSeasonStats, right: PlayerSeasonStats, key: string): number {
    const leftValue = (left as unknown as Record<string, unknown>)[key];
    const rightValue = (right as unknown as Record<string, unknown>)[key];
    if (typeof leftValue === 'string' || typeof rightValue === 'string') {
      return String(leftValue || '').localeCompare(String(rightValue || ''));
    }
    const leftNumber = leftValue == null ? Number.NEGATIVE_INFINITY : Number(leftValue);
    const rightNumber = rightValue == null ? Number.NEGATIVE_INFINITY : Number(rightValue);
    if (leftNumber === rightNumber) {
      return left.player_name.localeCompare(right.player_name);
    }
    return leftNumber - rightNumber;
  }
}
