import { Component, signal, computed, untracked, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../data-manager.service';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import type { Manager, Player, BudgetItem, AuctionState } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { RealtimeService } from '../services/realtime.service';
import { LeagueSeasonService } from '../services/league-season.service';

export type { Player, BudgetItem };

@Component({
  selector: 'app-auction',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  styleUrl: './auction.component.css',
  templateUrl: './auction.component.html'
})
export class AuctionComponent {
  players = signal<Player[]>([]);
  managers = signal<Manager[]>([]);
  budget = signal<BudgetItem[]>([]);
  auctionState = signal<AuctionState | null>(null);
  remainingMs = signal(0);
  bidCooldownMs = signal(0);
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
  actionError = signal('');
  bidding = signal(false);
  searchQuery = signal('');
  playersLoaded = signal(false);
  currentUser: AuthService['currentUser'];

  managersInLeague = computed(() =>
    this.managers().filter((manager) =>
      !manager.league_id || manager.league_id.toLowerCase() === this.leagueSeason.selectedLeague().toLowerCase()
    )
  );

  filteredPlayers = computed(() => {
    const query = (this.searchQuery() || '').trim().toLowerCase();
    const source = query
      ? this.players().filter((player) =>
          player.name?.toLowerCase().includes(query) ||
          player.code?.toLowerCase().includes(query)
        )
      : this.players();

    return [...source].sort((a, b) => Number(b.locked) - Number(a.locked) || b.amount - a.amount);
  });

  myRemaining = computed(() => {
    const user = this.currentUser();
    if (!user) {
      return null;
    }
    return this.remainingBudget(user.username);
  });

  myRosterCount = computed(() => {
    const user = this.currentUser();
    if (!user) {
      return null;
    }
    return this.characterCount(user.username);
  });

  maxCharacterRoster = computed(() => this.auctionState()?.max_character_roster || 12);

  isMyNominationTurn = computed(() => {
    const user = this.currentUser();
    const state = this.auctionState();
    if (!user || !state?.nomination_enabled || state.nominated_player_id) {
      return false;
    }
    if (user.is_admin) {
      return true;
    }
    return Boolean(state.nominating_manager_name && state.nominating_manager_name === user.username);
  });

  constructor(
    private dataService: DataService,
    public authService: AuthService,
    private realtimeService: RealtimeService,
    public leagueSeason: LeagueSeasonService,
    private router: Router
  ) {
    this.currentUser = this.authService.currentUser;
    effect(() => {
      this.leagueSeason.contextKey();
      this.realtimeService.revision();
      untracked(() => this.reloadAll());
    });

    effect(() => {
      const player = this.selectedPlayer();
      if (!player) {
        return;
      }
      if (player.locked) {
        untracked(() => this.cancelBid());
        return;
      }
      const minimum = this.minimumBid(player);
      untracked(() => {
        if ((Number(this.bidAmount()) || 0) < minimum) {
          this.bidAmount.set(minimum);
        }
      });
    });

    setInterval(() => {
      const state = this.auctionState();
      if (!state?.nomination_ends_at) {
        this.remainingMs.set(0);
      } else {
        this.remainingMs.set(Math.max(0, state.nomination_ends_at - Date.now()));
      }
      const lastBidAt = state?.last_bid_at;
      this.bidCooldownMs.set(lastBidAt ? Math.max(0, lastBidAt + 1000 - Date.now()) : 0);
    }, 250);
  }

  ngOnInit(): void {
    this.reloadAll();
  }

  remainingSeconds(): number {
    return Math.ceil(this.remainingMs() / 1000);
  }

  remainingClock(): string {
    const total = this.remainingSeconds();
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  isStadium(player: Player | null | undefined): boolean {
    return player?.kind === 'stadium';
  }

  reloadAll(): void {
    this.loadPlayers();
    this.loadManagers();
    this.loadBudget();
    this.loadAuctionState();
  }

  loadPlayers(): void {
    this.dataService.getPlayers(this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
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

  loadManagers(): void {
    this.dataService.getManagersByLeague(this.leagueSeason.selectedLeague()).subscribe({
      next: (data) => this.managers.set(data),
      error: () => this.loadError.set('Could not load managers. Start the auction server and refresh.')
    });
  }

  loadBudget(): void {
    this.dataService.getBudget(this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: (data) => this.budget.set(data),
      error: () => this.loadError.set('Could not load budgets. Start the auction server and refresh.')
    });
  }

  loadAuctionState(): void {
    this.dataService.getAuctionState(this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: (state) => {
        this.auctionState.set(state);
        this.remainingMs.set(state.remaining_ms || 0);
        this.bidCooldownMs.set(state.bid_cooldown_remaining_ms || 0);
      },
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
      .filter((player) => {
        if (exceptPlayerId != null && String(player.id) === String(exceptPlayerId)) {
          return false;
        }
        if (player.locked) {
          return player.bidder === managerName;
        }
        return player.bidder === managerName;
      })
      .reduce((sum, player) => sum + (player.locked ? Number(player.winning_amount) || 0 : Number(player.amount) || 0), 0);
  }

  remainingBudget(managerName: string): number {
    return this.capFor(managerName) - this.spentBy(managerName);
  }

  characterCount(managerName: string): number {
    return this.players().filter((player) => {
      if (player.kind === 'stadium') {
        return false;
      }
      if (player.locked) {
        return player.owner === managerName;
      }
      return player.bidder === managerName;
    }).length;
  }

  rosterFull(managerName: string, exceptPlayer?: Player): boolean {
    const count = this.players().filter((player) => {
      if (player.kind === 'stadium') {
        return false;
      }
      if (exceptPlayer && String(player.id) === String(exceptPlayer.id)) {
        return false;
      }
      if (player.locked) {
        return player.owner === managerName;
      }
      return player.bidder === managerName;
    }).length;
    return count >= this.maxCharacterRoster();
  }

  minimumBid(player: Player | undefined): number {
    return (Number(player?.amount) || 0) + 1;
  }

  canBid(player: Player): boolean {
    const state = this.auctionState();
    if (player.locked || state?.status === 'locked') {
      return false;
    }
    if (state?.nomination_enabled) {
      if (String(state.nominated_player_id) !== String(player.id)) {
        return false;
      }
    }
    const user = this.currentUser();
    if (user && player.kind !== 'stadium' && player.bidder !== user.username && this.rosterFull(user.username, player)) {
      return false;
    }
    return true;
  }

  myRosterBlocksBid(player: Player): boolean {
    const user = this.currentUser();
    return Boolean(
      user &&
      player.kind !== 'stadium' &&
      player.bidder !== user.username &&
      this.rosterFull(user.username, player)
    );
  }

  canNominate(player: Player): boolean {
    const state = this.auctionState();
    if (!this.currentUser() || player.locked || state?.status === 'locked') {
      return false;
    }
    if (!state?.nomination_enabled || state.nominated_player_id) {
      return false;
    }
    return this.isMyNominationTurn();
  }

  showBidDialog(player: Player): void {
    if (!this.canBid(player)) {
      return;
    }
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

    if (!Number.isInteger(bidAmount) || bidAmount < this.minimumBid(player)) {
      this.bidError.set(`Enter a whole dollar amount of at least $${this.minimumBid(player)}.`);
      return;
    }
    if (player.bidder === user.username) {
      this.bidError.set(`${user.username} already holds ${player.name}.`);
      return;
    }

    const remaining = this.capFor(user.username) - this.spentBy(user.username, player.id);
    if (bidAmount > remaining) {
      this.bidError.set(`${user.username} has $${Math.max(0, remaining)} left. This bid does not fit.`);
      return;
    }
    if (player.kind !== 'stadium' && this.rosterFull(user.username, player)) {
      this.bidError.set(`${user.username} already has a full roster of ${this.maxCharacterRoster()} characters.`);
      return;
    }

    this.bidding.set(true);
    this.bidError.set('');
    this.dataService.placeBid(
      player.id,
      bidAmount,
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
      next: () => {
        this.bidding.set(false);
        this.cancelBid();
        this.reloadAll();
      },
      error: (error) => {
        this.bidding.set(false);
        this.bidError.set(error?.error?.error || 'Could not place that bid.');
      }
    });
  }

  lockPlayer(player: Player): void {
    this.actionError.set('');
    this.dataService.lockPlayer(player.id, this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: () => this.reloadAll(),
      error: (error) => this.actionError.set(error?.error?.error || 'Could not lock that player.'),
    });
  }

  lockDraft(): void {
    this.actionError.set('');
    this.dataService.lockDraft(this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: () => this.reloadAll(),
      error: (error) => this.actionError.set(error?.error?.error || 'Could not lock the draft.'),
    });
  }

  toggleNominationMode(): void {
    const enabled = !this.auctionState()?.nomination_enabled;
    this.dataService.setNominationMode(enabled, this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: () => this.reloadAll(),
      error: (error) => this.actionError.set(error?.error?.error || 'Could not update nomination mode.'),
    });
  }

  nominate(player: Player): void {
    this.dataService.nominatePlayer(player.id, this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: () => this.reloadAll(),
      error: (error) => this.actionError.set(error?.error?.error || 'Could not nominate that player.'),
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
