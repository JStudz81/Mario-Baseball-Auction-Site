import { Component, signal, computed, untracked, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DataService } from '../data-manager.service';
import type { Manager, Player, BudgetItem } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { RealtimeService } from '../services/realtime.service';
import { LeagueSeasonService } from '../services/league-season.service';

@Component({
  selector: 'app-roster',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styleUrl: './roster.component.css',
  templateUrl: './roster.component.html'
})
export class RosterComponent {
  players = signal<Player[]>([]);
  managers = signal<Manager[]>([]);
  budget = signal<BudgetItem[]>([]);
  selectedManagerName = signal('');
  loadError = signal('');
  saveError = signal('');
  playersLoaded = signal(false);
  managersLoaded = signal(false);
  currentUser: AuthService['currentUser'];
  positionDrafts = signal<Record<string, string>>({});

  managersInLeague = computed(() =>
    this.managers().filter((manager) =>
      !manager.league_id || manager.league_id.toLowerCase() === this.leagueSeason.selectedLeague().toLowerCase()
    )
  );

  selectedManager = computed(() =>
    this.managersInLeague().find((manager) => manager.name === this.selectedManagerName())
  );

  selectedTeamLabel = computed(() => {
    const manager = this.selectedManager();
    if (!manager) {
      return 'Team roster';
    }
    return manager.team || manager.name;
  });

  rosterPlayers = computed(() => this.players());

  rosterSize = computed(() => this.rosterPlayers().length);

  spent = computed(() =>
    this.rosterPlayers().reduce((sum, player) => sum + (Number(player.amount) || 0), 0)
  );

  cap = computed(() => {
    const manager = this.selectedManager();
    if (!manager) {
      return 0;
    }
    const budgetItem = this.budget().find((item) => String(item.manager_id) === String(manager.id));
    return Number(budgetItem?.amount) || 0;
  });

  remaining = computed(() => this.cap() - this.spent());

  canEditRoles = computed(() => {
    const user = this.currentUser();
    const manager = this.selectedManager();
    if (!user || !manager) {
      return false;
    }
    return Boolean(user.is_admin) || user.username === manager.name;
  });

  constructor(
    private dataService: DataService,
    public authService: AuthService,
    private realtimeService: RealtimeService,
    public leagueSeason: LeagueSeasonService,
    private router: Router,
    private route: ActivatedRoute
  ) {
    this.currentUser = this.authService.currentUser;
    effect(() => {
      this.leagueSeason.contextKey();
      this.realtimeService.revision();
      untracked(() => this.loadLeagueData());
    });
  }

  ngOnInit(): void {
    const routeManagerId = this.route.snapshot.paramMap.get('managerId');
    if (routeManagerId) {
      this.selectedManagerName.set('');
    }
    this.loadLeagueData();
  }

  selectManager(managerName: string): void {
    this.selectedManagerName.set(managerName);
    this.loadRoster();
  }

  navigateToAuction(): void {
    this.router.navigate(['/auction']);
  }

  positionValue(player: Player): string {
    return this.positionDrafts()[String(player.id)] ?? player.position ?? '';
  }

  updatePositionDraft(player: Player, value: string): void {
    this.positionDrafts.update((current) => ({ ...current, [String(player.id)]: value }));
  }

  savePosition(player: Player): void {
    if (!player.locked) {
      return;
    }
    this.saveError.set('');
    this.dataService.updateRosterRole(
      player.id,
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      { position: this.positionValue(player) }
    ).subscribe({
      next: () => this.loadRoster(),
      error: (error) => this.saveError.set(error?.error?.error || 'Could not save position.'),
    });
  }

  toggleCaptain(player: Player): void {
    if (!player.locked) {
      return;
    }
    this.saveError.set('');
    this.dataService.updateRosterRole(
      player.id,
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      { is_captain: !player.is_captain }
    ).subscribe({
      next: () => this.loadRoster(),
      error: (error) => this.saveError.set(error?.error?.error || 'Could not update captain.'),
    });
  }

  private loadLeagueData(): void {
    this.loadManagers();
    this.loadBudget();
  }

  private loadManagers(): void {
    this.dataService.getManagersByLeague(this.leagueSeason.selectedLeague()).subscribe({
      next: (data) => {
        this.managers.set(data);
        this.managersLoaded.set(true);
        this.applyDefaultTeam();
        this.loadRoster();
      },
      error: () => {
        this.managersLoaded.set(true);
        this.loadError.set('Could not load managers. Start the auction server and refresh.');
      }
    });
  }

  private loadBudget(): void {
    this.dataService.getBudget(this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: (data) => this.budget.set(data),
      error: () => this.loadError.set('Could not load budgets. Start the auction server and refresh.')
    });
  }

  private loadRoster(): void {
    const managerName = this.selectedManagerName();
    if (!managerName) {
      this.players.set([]);
      this.playersLoaded.set(true);
      return;
    }
    this.dataService.getRoster(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      managerName
    ).subscribe({
      next: (result) => {
        this.players.set(result.players);
        this.loadError.set('');
        this.playersLoaded.set(true);
      },
      error: () => {
        this.playersLoaded.set(true);
        this.loadError.set('Could not load roster. Start the auction server and refresh.');
      }
    });
  }

  private applyDefaultTeam(): void {
    const managers = this.managersInLeague();
    const routeManagerId = this.route.snapshot.paramMap.get('managerId');
    if (routeManagerId) {
      const match = managers.find((manager) => manager.id === routeManagerId);
      if (match) {
        this.selectedManagerName.set(match.name);
        return;
      }
    }

    const current = this.selectedManagerName();
    if (current && managers.some((manager) => manager.name === current)) {
      return;
    }

    const username = this.currentUser()?.username;
    if (username && managers.some((manager) => manager.name === username)) {
      this.selectedManagerName.set(username);
      return;
    }

    this.selectedManagerName.set(managers[0]?.name || '');
  }
}
