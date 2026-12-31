import { Component, signal, computed, untracked, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../data-manager.service';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';


import type { Manager, Player, BudgetItem, League } from '../data-manager.service';
import { AuthService, User } from '../services/auth.service';
import { RealtimeService } from '../services/realtime.service';

export type { Player, BudgetItem };

@Component({
  selector: 'app-auction',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styleUrl: './auction.component.css',
  templateUrl: './auction.component.html'
})
export class AuctionComponent {
  players = signal<Player[]>([]);
  managers = signal<Manager[]>([]);
  budget = signal<BudgetItem[]>([]);
  leagues = signal<League[]>([]);
  selectedLeague = signal('Main');
  selectedPlayerId = signal<string | number | undefined>(undefined);
  selectedPlayer = computed(() => {
    const selectedId = this.selectedPlayerId();
    if (selectedId === undefined || selectedId === null || selectedId === '') {
      return undefined;
    }
    return this.players().find((player) => String(player.id) === String(selectedId));
  });
  bidAmount = signal(1);
  bidError = signal('');
  loadError = signal('');
  bidding = signal(false);
  searchQuery = signal('');
  playersLoaded = signal(false);
  currentUser = signal<User | null>(null);

  managersInLeague = computed(() =>
    this.managers().filter((manager) => manager.league_id === this.selectedLeague())
  );

  filteredPlayers = computed(() => {
    const query = (this.searchQuery() || '').trim().toLowerCase();
    const source = query
      ? this.players().filter((player) =>
          player.name?.toLowerCase().includes(query) ||
          player.code?.toLowerCase().includes(query) ||
          (player.number != null && String(player.number).includes(query))
        )
      : this.players();

    return [...source].sort((a, b) => b.amount - a.amount);
  });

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

    effect(() => {
      const player = this.selectedPlayer();
      if (!player) {
        return;
      }
      const minimum = this.minimumBid(player);
      untracked(() => {
        if ((Number(this.bidAmount()) || 0) < minimum) {
          this.bidAmount.set(minimum);
        }
      });
    });
  }

  ngOnInit(): void {
    this.dataService.getLeagues().subscribe({
      next: (leagues) => {
        this.leagues.set(leagues);
        if (leagues.length && !leagues.some((league) => league.id === this.selectedLeague())) {
          this.selectedLeague.set(leagues[0].id);
        }
      },
      error: () => this.loadError.set('Could not load leagues. Start the auction server and refresh.')
    });

    this.dataService.getBudget().subscribe({
      next: (data) => this.budget.set(data),
      error: () => this.loadError.set('Could not load budgets. Start the auction server and refresh.')
    });

    this.dataService.getManagersByLeague(this.selectedLeague()).subscribe({
      next: (data) => this.managers.set(data),
      error: () => this.loadError.set('Could not load managers. Start the auction server and refresh.')
    });

    // Load current authenticated user
    this.currentUser.set(this.authService.getCurrentUser())
    console.log(this.currentUser())

    this.loadPlayers();
  }

  selectLeague(leagueId: string): void {
    if (!leagueId || leagueId === this.selectedLeague()) {
      return;
    }
    this.selectedLeague.set(leagueId);
    this.playersLoaded.set(false);
    this.loadPlayers();
    this.dataService.getManagersByLeague(this.selectedLeague()).subscribe({
      next: (data) => this.managers.set(data),
      error: () => this.loadError.set('Could not load managers. Start the auction server and refresh.')
    });
  }

  loadPlayers(): void {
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

  capFor(managerName: string): number {
    const manager = this.managersInLeague().find((item) => item.name === managerName);
    if (!manager) {
      return 0;
    }
    const budgetItem = this.budget().find((item) => String(item.manager_id) === String(manager.id));
    return Number(budgetItem?.amount) || 0;
  }

  spentBy(managerName: string, exceptPlayerId?: string | number): number {
    return this.players()
      .filter((player) => player.bidder === managerName && player.id !== exceptPlayerId)
      .reduce((sum, player) => sum + (Number(player.amount) || 0), 0);
  }

  remainingBudget(managerName: string): number {
    return this.capFor(managerName) - this.spentBy(managerName);
  }

  minimumBid(player: Player | undefined): number {
    return (Number(player?.amount) || 0) + 1;
  }

  showBidDialog(player: Player): void {
    this.selectedPlayerId.set(player.id);
    this.bidAmount.set(this.minimumBid(player));
    this.bidError.set('');
    const dialog = document.getElementById('bid-dialog') as HTMLDialogElement | null;
    dialog?.showModal();
  }

  placeBid(): void {
    const player = this.selectedPlayer();
    const bidAmount = Number(this.bidAmount());

    if (!player) {
      this.bidError.set('Choose a player first.');
      return;
    }
    
    const user = this.currentUser();

    if (!user) {
      this.bidError.set('You must be logged in to place a bid. Please login with your account.');
      return;
    }

    const bidderName = user.username;
    
    // Validate that the bidder matches the authenticated user's manager (always true now)

    if (!Number.isInteger(bidAmount) || bidAmount < this.minimumBid(player)) {
      this.bidError.set(`Enter a whole dollar amount of at least $${this.minimumBid(player)}.`);
      return;
    }
    if (player.bidder === bidderName) {
      this.bidError.set(`${bidderName} already holds ${player.name}.`);
      return;
    }

    const remaining = this.capFor(bidderName) - this.spentBy(bidderName, player.id);
    if (bidAmount > remaining) {
      this.bidError.set(`${bidderName} has $${Math.max(0, remaining)} left. This bid does not fit.`);
      return;
    }

    this.bidding.set(true);
    this.bidError.set('');
    this.dataService.placeBid(player.id, bidderName, bidAmount, this.selectedLeague()).subscribe({
      next: (result) => {
        this.players.update((list) =>
          list.map((item) => item.id === result.player.id ? result.player : item)
        );
        this.bidding.set(false);
        this.cancelBid();
      },
      error: (error) => {
        this.bidding.set(false);
        this.bidError.set(error?.error?.error || 'Could not place that bid.');
      }
    });
  }

  adjustBid(step: number): void {
    const player = this.selectedPlayer();
    const next = Math.max(this.minimumBid(player), (Number(this.bidAmount()) || 0) + step);
    this.bidAmount.set(next);
  }

  updateSearchQuery(value: string): void {
    this.searchQuery.set(value);
  }

  navigateToRoster(): void {
    this.router.navigate(['/roster']);
  }

  cancelBid(): void {
    const dialog = document.getElementById('bid-dialog') as HTMLDialogElement | null;
    dialog?.close();
    this.selectedPlayerId.set(undefined);
    this.bidError.set('');
    this.bidding.set(false);
  }
}