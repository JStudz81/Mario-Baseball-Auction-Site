import { Component, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { DataService, PlayerStatsDetail } from '../data-manager.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

@Component({
  selector: 'app-player-stats',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './player-stats.component.html',
  styleUrl: './player-stats.component.css',
})
export class PlayerStatsComponent {
  private route = inject(ActivatedRoute);
  private dataService = inject(DataService);
  public leagueSeason = inject(LeagueSeasonService);
  private realtimeService = inject(RealtimeService);

  detail = signal<PlayerStatsDetail | null>(null);
  loadError = signal('');
  loaded = signal(false);
  playerId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('playerId') || '')),
    { initialValue: this.route.snapshot.paramMap.get('playerId') || '' }
  );

  constructor() {
    effect(() => {
      this.leagueSeason.contextKey();
      this.realtimeService.revision();
      this.playerId();
      untracked(() => this.reload());
    });
  }

  reload(): void {
    const playerId = this.playerId();
    if (!playerId) {
      this.loaded.set(true);
      this.loadError.set('That player was not found.');
      this.detail.set(null);
      return;
    }

    this.dataService.getPlayerSeasonStats(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      playerId
    ).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.loaded.set(true);
        this.loadError.set('');
      },
      error: (error) => {
        this.detail.set(null);
        this.loaded.set(true);
        this.loadError.set(error?.error?.error || 'Could not load stats for that player.');
      },
    });
  }
}
