import { Component, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DataService, LeagueSchedule, ScheduleGame, ScheduleWeek } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';
import { TwitchPlayerComponent } from '../twitch-player/twitch-player.component';

interface ScoreDraft {
  away: string;
  home: string;
}

@Component({
  selector: 'app-schedule',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TwitchPlayerComponent],
  templateUrl: './schedule.component.html',
  styleUrl: './schedule.component.css',
})
export class ScheduleComponent {
  schedule = signal<LeagueSchedule | null>(null);
  selectedWeek = signal(0);
  loadError = signal('');
  actionError = signal('');
  actionSuccess = signal('');
  loaded = signal(false);
  generating = signal(false);
  importing = signal(false);
  savingGameId = signal<number | null>(null);
  uploadingGameId = signal<number | null>(null);
  pendingUploadGame = signal<ScheduleGame | null>(null);
  scoreDrafts = signal<Record<number, ScoreDraft>>({});
  currentUser: AuthService['currentUser'];
  private weekContext = '';
  private weekInitialized = false;

  visibleWeeks = computed<ScheduleWeek[]>(() => {
    const weeks = this.schedule()?.weeks || [];
    const week = this.selectedWeek();
    if (!week) {
      return weeks;
    }
    return weeks.filter((item) => item.week === week);
  });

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
    const context = this.leagueSeason.contextKey();
    if (this.weekContext !== context) {
      this.weekContext = context;
      this.weekInitialized = false;
      this.selectedWeek.set(0);
      this.actionError.set('');
      this.actionSuccess.set('');
    }

    this.dataService.getSchedule(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
      next: (schedule) => {
        this.schedule.set(schedule);
        this.loaded.set(true);
        this.loadError.set('');
        this.syncDrafts(schedule);
        const weeks = schedule.weeks || [];
        if (!weeks.length) {
          this.selectedWeek.set(0);
          this.weekInitialized = false;
          return;
        }
        if (!this.weekInitialized) {
          this.selectedWeek.set(schedule.current_week || weeks[0].week);
          this.weekInitialized = true;
        } else if (this.selectedWeek() && !weeks.some((week) => week.week === this.selectedWeek())) {
          this.selectedWeek.set(schedule.current_week || weeks[0].week);
        }
      },
      error: () => {
        this.loaded.set(true);
        this.loadError.set('Could not load the schedule. Start the auction server and refresh.');
      },
    });
  }

  teamLabel(team: { team?: string | null; name: string }): string {
    return team.team || team.name;
  }

  canEditScores(): boolean {
    return Boolean(this.currentUser()?.is_admin)
      && this.leagueSeason.isCurrentSeason()
      && !this.schedule()?.scores_locked
      && !this.schedule()?.archived;
  }

  canImportStandings(): boolean {
    return Boolean(this.currentUser()?.is_admin) && !this.leagueSeason.isCurrentSeason();
  }

  draftFor(game: ScheduleGame): ScoreDraft {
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

  saveScore(game: ScheduleGame): void {
    const draft = this.draftFor(game);
    const away = Number(draft.away);
    const home = Number(draft.home);
    if (draft.away === '' || draft.home === '' || !Number.isInteger(away) || !Number.isInteger(home) || away < 0 || home < 0) {
      this.actionError.set('Enter whole-number scores of 0 or more for both teams.');
      this.actionSuccess.set('');
      return;
    }

    this.savingGameId.set(game.id);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.dataService.recordScheduleScore(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      game.id,
      home,
      away
    ).subscribe({
      next: (schedule) => {
        this.schedule.set(schedule);
        this.syncDrafts(schedule);
        this.savingGameId.set(null);
        this.actionSuccess.set('Score saved.');
        this.realtimeService.bump();
      },
      error: (error) => {
        this.savingGameId.set(null);
        this.actionError.set(error?.error?.error || 'Could not save that score.');
      },
    });
  }

  canUploadStats(): boolean {
    return Boolean(this.currentUser()?.is_admin)
      && this.leagueSeason.isCurrentSeason()
      && !this.schedule()?.scores_locked
      && !this.schedule()?.archived;
  }

  startUpload(game: ScheduleGame, input: HTMLInputElement): void {
    if (!this.canUploadStats() || this.uploadingGameId()) {
      return;
    }
    this.pendingUploadGame.set(game);
    input.value = '';
    input.click();
  }

  onStatsFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const game = this.pendingUploadGame();
    this.pendingUploadGame.set(null);
    if (!file || !game) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      let stats: unknown;
      try {
        stats = JSON.parse(String(reader.result || ''));
      } catch {
        this.actionError.set('That file is not valid JSON.');
        this.actionSuccess.set('');
        return;
      }

      const away = this.teamLabel(game.away);
      const home = this.teamLabel(game.home);
      if (!window.confirm(`Upload this stat sheet for ${away} at ${home} and post the score from the file?`)) {
        return;
      }

      this.uploadingGameId.set(game.id);
      this.actionError.set('');
      this.actionSuccess.set('');
      this.dataService.uploadBoxScore(
        this.leagueSeason.selectedLeague(),
        this.leagueSeason.selectedSeason(),
        game.id,
        stats
      ).subscribe({
        next: (result) => {
          this.schedule.set(result.schedule);
          this.syncDrafts(result.schedule);
          this.uploadingGameId.set(null);
          this.actionSuccess.set(
            `Box score saved. ${this.teamLabel(game.away)} ${result.box_score.game.away_score}–${result.box_score.game.home_score} ${this.teamLabel(game.home)}.`
          );
          this.realtimeService.bump();
        },
        error: (error) => {
          this.uploadingGameId.set(null);
          this.actionError.set(error?.error?.error || 'Could not upload that stat sheet.');
        },
      });
    };
    reader.onerror = () => {
      this.actionError.set('Could not read that file.');
      this.actionSuccess.set('');
    };
    reader.readAsText(file);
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
          `Imported ${result.regular_game_count || 0} regular-season games for ${result.division_count || 0} divisions.`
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

  generateSchedule(): void {
    const current = this.schedule();
    const games = current?.regular_season_games || 0;
    const replacing = Boolean(current?.generated);
    const message = replacing
      ? `Replace the current ${this.leagueSeason.selectedLeague()} schedule with a new ${games}-game season?`
      : `Generate a ${games}-game regular season for ${this.leagueSeason.selectedLeague()}?`;
    if (!window.confirm(message)) {
      return;
    }

    this.generating.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.dataService.generateSchedule(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
      next: (schedule) => {
        this.schedule.set(schedule);
        this.syncDrafts(schedule);
        this.selectedWeek.set(schedule.current_week || schedule.weeks[0]?.week || 0);
        this.weekInitialized = true;
        this.generating.set(false);
        this.actionSuccess.set('Schedule generated.');
        this.realtimeService.bump();
      },
      error: (error) => {
        this.generating.set(false);
        this.actionError.set(error?.error?.error || 'Could not generate the schedule.');
      },
    });
  }

  private syncDrafts(schedule: LeagueSchedule): void {
    const drafts: Record<number, ScoreDraft> = {};
    for (const week of schedule.weeks || []) {
      for (const game of week.games || []) {
        drafts[game.id] = {
          away: game.away_score == null ? '' : String(game.away_score),
          home: game.home_score == null ? '' : String(game.home_score),
        };
      }
    }
    this.scoreDrafts.set(drafts);
  }
}
