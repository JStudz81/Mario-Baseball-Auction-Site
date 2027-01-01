import { Component, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DataService, Manager, Player } from '../data-manager.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

interface TeamCard {
  manager: Manager;
  players: Player[];
  stadiums: Player[];
}

@Component({
  selector: 'app-teams',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './teams.component.html',
  styleUrl: './teams.component.css',
})
export class TeamsComponent {
  teams = signal<TeamCard[]>([]);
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

  teamCount = computed(() => this.teams().length);

  reload(): void {
    const league = this.leagueSeason.selectedLeague();
    const season = this.leagueSeason.selectedSeason();
    this.dataService.getManagersByLeague(league, season).subscribe({
      next: (managers) => {
        if (!managers.length) {
          this.teams.set([]);
          this.loaded.set(true);
          return;
        }
        const cards: TeamCard[] = [];
        let remaining = managers.length;
        for (const manager of managers) {
          this.dataService.getRoster(league, season, manager.name).subscribe({
            next: (result) => {
              const roster = result.players || [];
              cards.push({
                manager,
                players: roster.filter((player) => player.kind !== 'stadium'),
                stadiums: roster.filter((player) => player.kind === 'stadium' && player.locked),
              });
              remaining -= 1;
              if (remaining === 0) {
                this.teams.set(cards.sort((a, b) => (a.manager.team || a.manager.name).localeCompare(b.manager.team || b.manager.name)));
                this.loaded.set(true);
                this.loadError.set('');
              }
            },
            error: () => {
              remaining -= 1;
              this.loadError.set('Could not load one or more team rosters.');
              if (remaining === 0) {
                this.teams.set(cards);
                this.loaded.set(true);
              }
            },
          });
        }
      },
      error: () => {
        this.loaded.set(true);
        this.loadError.set('Could not load teams. Start the auction server and refresh.');
      },
    });
  }
}
