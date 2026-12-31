import { Component, signal, computed, untracked, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DataService } from '../data-manager.service';
import type { Manager, Player, BudgetItem, League } from '../data-manager.service';
import { AuthService, User } from '../services/auth.service';
import { RealtimeService } from '../services/realtime.service';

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
  leagues = signal<League[]>([]);
  selectedLeague = signal('Main');
  selectedManagerName = signal('');
  loadError = signal('');
  playersLoaded = signal(false);
  managersLoaded = signal(false);
  currentUser = signal<User | null>(null);

  managersInLeague = computed(() =>
    this.managers().filter((manager) =>
      !manager.league_id || manager.league_id.toLowerCase() === this.selectedLeague().toLowerCase()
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

  rosterPlayers = computed(() => {
    const name = this.selectedManagerName();
    if (!name) {
      return [];
    }
    return this.players()
      .filter((player) => player.bidder === name)
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  });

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

  constructor(
    private dataService: DataService,
    private authService: AuthService,
    private realtimeService: RealtimeService,
    private router: Router
  ) {
    effect(() => {
      if (this.realtimeService.revision() === 0) {
        return;
      }
      untracked(() => this.loadPlayers());
    });
  }

  ngOnInit(): void {
    const user = this.authService.getCurrentUser();
    this.currentUser.set(user);
    if (user?.league) {
      this.selectedLeague.set(user.league);
    }

    this.dataService.getLeagues().subscribe({
      next: (leagues) => {
        this.leagues.set(leagues);
        if (leagues.length && !leagues.some((league) => league.id === this.selectedLeague())) {
          this.selectedLeague.set(leagues[0].id);
          this.loadLeagueData();
        }
      },
      error: () => this.loadError.set('Could not load leagues. Start the auction server and refresh.')
    });

    this.dataService.getBudget().subscribe({
      next: (data) => this.budget.set(data),
      error: () => this.loadError.set('Could not load budgets. Start the auction server and refresh.')
    });

    this.loadLeagueData();
  }

  selectLeague(leagueId: string): void {
    if (!leagueId || leagueId === this.selectedLeague()) {
      return;
    }
    this.selectedLeague.set(leagueId);
    this.selectedManagerName.set('');
    this.playersLoaded.set(false);
    this.managersLoaded.set(false);
    this.loadLeagueData();
  }

  selectManager(managerName: string): void {
    this.selectedManagerName.set(managerName);
  }

  navigateToAuction(): void {
    this.router.navigate(['/auction']);
  }

  private loadLeagueData(): void {
    this.loadPlayers();
    this.loadManagers();
  }

  private loadManagers(): void {
    this.dataService.getManagersByLeague(this.selectedLeague()).subscribe({
      next: (data) => {
        this.managers.set(data);
        this.managersLoaded.set(true);
        this.applyDefaultTeam();
      },
      error: () => {
        this.managersLoaded.set(true);
        this.loadError.set('Could not load managers. Start the auction server and refresh.');
      }
    });
  }

  private loadPlayers(): void {
    this.dataService.getPlayers(this.selectedLeague()).subscribe({
      next: (data) => {
        this.players.set(data);
        this.loadError.set('');
        this.playersLoaded.set(true);
      },
      error: () => {
        this.playersLoaded.set(true);
        this.loadError.set('Could not load players. Start the auction server and refresh.');
      }
    });
  }

  private applyDefaultTeam(): void {
    const managers = this.managersInLeague();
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
