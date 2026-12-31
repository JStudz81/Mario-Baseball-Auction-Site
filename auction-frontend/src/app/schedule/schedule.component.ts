import { Component, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService, LeagueSchedule, ScheduleWeek } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

@Component({
  selector: 'app-schedule',
  standalone: true,
  imports: [CommonModule, FormsModule],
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
}
