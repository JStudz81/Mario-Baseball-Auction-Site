import { Component, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService, PlayoffBracket, PlayoffGame, PlayoffTeam } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

interface ScoreDraft {
  away: string;
  home: string;
}

const FALLBACK_COLORS = ['#c4553a', '#1a3a5a', '#1f7a3a', '#b8860b', '#5a3d8a', '#2c6e8a'];

@Component({
  selector: 'app-playoffs',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './playoffs.component.html',
  styleUrl: './playoffs.component.css',
})
export class PlayoffsComponent {
  playoffs = signal<PlayoffBracket | null>(null);
  loadError = signal('');
  actionError = signal('');
  actionSuccess = signal('');
  loaded = signal(false);
  starting = signal(false);
  savingGameId = signal<number | null>(null);
  scoreDrafts = signal<Record<number, ScoreDraft>>({});
  currentUser: AuthService['currentUser'];

  gameBySlot(slot: string): PlayoffGame | null {
    return (this.playoffs()?.games || []).find((game) => game.slot === slot) || null;
  }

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

  reload(): void {
    this.dataService.getPlayoffs(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
      next: (playoffs) => {
        this.playoffs.set(playoffs);
        this.loaded.set(true);
        this.loadError.set('');
        this.syncDrafts(playoffs);
      },
      error: () => {
        this.loaded.set(true);
        this.loadError.set('Could not load the playoffs. Start the auction server and refresh.');
      },
    });
  }

  teamLabel(team: PlayoffTeam | null | undefined): string {
    if (!team) {
      return 'TBD';
    }
    return team.team || team.name;
  }

  teamInitials(team: PlayoffTeam | null | undefined): string {
    const label = this.teamLabel(team).trim();
    if (!team || label === 'TBD') {
      return '?';
    }
    const parts = label.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return label.slice(0, 2).toUpperCase();
  }

  teamColor(team: PlayoffTeam | null | undefined, index = 0): string {
    if (team?.color) {
      return team.color;
    }
    return FALLBACK_COLORS[index % FALLBACK_COLORS.length];
  }

  recordLabel(row: { wins: number; losses: number; ties: number }): string {
    return row.ties ? `${row.wins}-${row.losses}-${row.ties}` : `${row.wins}-${row.losses}`;
  }

  canEdit(game: PlayoffGame): boolean {
    return Boolean(this.currentUser()?.is_admin)
      && this.leagueSeason.isCurrentSeason()
      && !this.playoffs()?.archived
      && game.ready;
  }

  draftFor(game: PlayoffGame): ScoreDraft {
    return this.scoreDrafts()[game.id] || { away: '', home: '' };
  }

  updateDraft(gameId: number, side: 'away' | 'home', value: string | number): void {
    const current = this.scoreDrafts();
    const draft = current[gameId] || { away: '', home: '' };
    this.scoreDrafts.set({
      ...current,
      [gameId]: { ...draft, [side]: value == null ? '' : String(value) },
    });
  }

  startPlayoffs(): void {
    if (!window.confirm('Start the playoffs from the current regular-season standings?')) {
      return;
    }
    this.starting.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.dataService.startPlayoffs(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
      next: (playoffs) => {
        this.playoffs.set(playoffs);
        this.syncDrafts(playoffs);
        this.starting.set(false);
        this.actionSuccess.set('Playoffs started.');
        this.realtimeService.bump();
      },
      error: (error) => {
        this.starting.set(false);
        this.actionError.set(error?.error?.error || 'Could not start the playoffs.');
      },
    });
  }

  saveScore(game: PlayoffGame): void {
    const draft = this.draftFor(game);
    const away = Number(draft.away);
    const home = Number(draft.home);
    if (draft.away === '' || draft.home === '' || !Number.isInteger(away) || !Number.isInteger(home) || away < 0 || home < 0) {
      this.actionError.set('Enter whole-number scores of 0 or more for both teams.');
      this.actionSuccess.set('');
      return;
    }
    if (away === home) {
      this.actionError.set('Playoff games cannot end in a tie.');
      this.actionSuccess.set('');
      return;
    }

    this.savingGameId.set(game.id);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.dataService.recordPlayoffScore(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      game.id,
      home,
      away
    ).subscribe({
      next: (playoffs) => {
        this.playoffs.set(playoffs);
        this.syncDrafts(playoffs);
        this.savingGameId.set(null);
        this.actionSuccess.set('Playoff score saved.');
        this.realtimeService.bump();
      },
      error: (error) => {
        this.savingGameId.set(null);
        this.actionError.set(error?.error?.error || 'Could not save that playoff score.');
      },
    });
  }

  private syncDrafts(playoffs: PlayoffBracket): void {
    const drafts: Record<number, ScoreDraft> = {};
    for (const game of playoffs.games || []) {
      drafts[game.id] = {
        away: game.away_score == null ? '' : String(game.away_score),
        home: game.home_score == null ? '' : String(game.home_score),
      };
    }
    this.scoreDrafts.set(drafts);
  }
}
