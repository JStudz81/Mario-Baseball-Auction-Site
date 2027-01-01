import { Component, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DataService, LeaguePlayerStats, PlayerSeasonStats } from '../data-manager.service';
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
  loaded = signal(false);
  query = signal('');
  view = signal<StatsView>('batting');
  sortKey = signal('batting_average_value');
  sortDir = signal<'asc' | 'desc'>('desc');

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

  constructor(
    private dataService: DataService,
    public leagueSeason: LeagueSeasonService,
    private realtimeService: RealtimeService
  ) {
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
