import { Component, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { DataService, GameBoxScore } from '../data-manager.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

@Component({
  selector: 'app-box-score',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './box-score.component.html',
  styleUrl: './box-score.component.css',
})
export class BoxScoreComponent {
  private route = inject(ActivatedRoute);
  private dataService = inject(DataService);
  public leagueSeason = inject(LeagueSeasonService);
  private realtimeService = inject(RealtimeService);

  boxScore = signal<GameBoxScore | null>(null);
  loadError = signal('');
  loaded = signal(false);
  gameId = toSignal(
    this.route.paramMap.pipe(map((params) => Number(params.get('gameId')))),
    { initialValue: Number(this.route.snapshot.paramMap.get('gameId')) }
  );

  constructor() {
    effect(() => {
      this.leagueSeason.contextKey();
      this.realtimeService.revision();
      this.gameId();
      untracked(() => this.reload());
    });
  }

  teamLabel(team: { team?: string | null; name: string } | null | undefined): string {
    return team?.team || team?.name || 'Team';
  }

  reload(): void {
    const gameId = this.gameId();
    if (!Number.isInteger(gameId) || gameId < 1) {
      this.loaded.set(true);
      this.loadError.set('That game was not found.');
      this.boxScore.set(null);
      return;
    }

    this.dataService.getBoxScore(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      gameId
    ).subscribe({
      next: (boxScore) => {
        this.boxScore.set(boxScore);
        this.loaded.set(true);
        this.loadError.set('');
      },
      error: (error) => {
        this.boxScore.set(null);
        this.loaded.set(true);
        this.loadError.set(error?.error?.error || 'Could not load that box score.');
      },
    });
  }
}
