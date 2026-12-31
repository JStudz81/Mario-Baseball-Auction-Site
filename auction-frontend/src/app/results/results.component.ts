import { Component, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService, Player } from '../data-manager.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

@Component({
  selector: 'app-results',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './results.component.html',
  styleUrl: './results.component.css',
})
export class ResultsComponent {
  results = signal<Player[]>([]);
  expandedId = signal<string | number | null>(null);
  loadError = signal('');
  loaded = signal(false);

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

  reload(): void {
    this.dataService.getDraftResults(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
      next: (results) => {
        this.results.set(results || []);
        this.loaded.set(true);
        this.loadError.set('');
      },
      error: () => {
        this.loaded.set(true);
        this.loadError.set('Could not load draft results. Start the auction server and refresh.');
      },
    });
  }

  toggle(player: Player): void {
    this.expandedId.set(this.expandedId() === player.id ? null : player.id);
  }
}
