import { Component, OnDestroy, computed, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { DataService } from '../data-manager.service';
import type { AuctionState, BidHistoryItem, BudgetItem, Manager, Player } from '../data-manager.service';
import { LeagueSeasonService } from '../services/league-season.service';
import { RealtimeService } from '../services/realtime.service';

type TvPhase = 'loading' | 'error' | 'locked' | 'idle' | 'waiting' | 'on-block' | 'sold' | 'unsold';

interface SoldFlash {
  player: Player;
  winner: string;
  amount: number;
}

@Component({
  selector: 'app-tv',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './tv.component.html',
  styleUrl: './tv.component.css',
})
export class TvComponent implements OnDestroy {
  auctionState = signal<AuctionState | null>(null);
  players = signal<Player[]>([]);
  managers = signal<Manager[]>([]);
  budget = signal<BudgetItem[]>([]);
  bidHistory = signal<BidHistoryItem[]>([]);
  remainingMs = signal(0);
  bidCooldownMs = signal(0);
  loadError = signal('');
  loaded = signal(false);
  soldFlash = signal<SoldFlash | null>(null);
  unsoldPlayer = signal<Player | null>(null);

  managersInLeague = computed(() =>
    this.managers().filter((manager) =>
      !manager.league_id || manager.league_id.toLowerCase() === this.leagueSeason.selectedLeague().toLowerCase()
    )
  );

  nominatedPlayer = computed(() => {
    const nominated = this.auctionState()?.nominated_player;
    if (!nominated) {
      return null;
    }
    return this.players().find((player) => String(player.id) === String(nominated.id)) || nominated;
  });

  featuredPlayer = computed(() => {
    return this.soldFlash()?.player || this.unsoldPlayer() || this.nominatedPlayer();
  });

  recentBids = computed(() => [...this.bidHistory()].reverse().slice(-8));

  phase = computed<TvPhase>(() => {
    if (this.loadError()) {
      return 'error';
    }
    if (!this.loaded()) {
      return 'loading';
    }
    if (this.soldFlash()) {
      return 'sold';
    }
    if (this.unsoldPlayer()) {
      return 'unsold';
    }
    const state = this.auctionState();
    if (state?.status === 'locked') {
      return 'locked';
    }
    if (!state?.nomination_enabled) {
      return 'idle';
    }
    if (state.nominated_player) {
      return 'on-block';
    }
    return 'waiting';
  });

  clockUrgent = computed(() => this.phase() === 'on-block' && this.remainingMs() > 0 && this.remainingMs() <= 10000);

  private lastContextKey = '';
  private lastNominatedId: string | null = null;
  private lastNominatedPlayer: Player | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setInterval>;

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

    this.clockTimer = setInterval(() => {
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

  ngOnDestroy(): void {
    clearInterval(this.clockTimer);
    this.clearFlashTimer();
  }

  remainingClock(): string {
    const total = Math.ceil(this.remainingMs() / 1000);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  isStadium(player: Player | null | undefined): boolean {
    return player?.kind === 'stadium';
  }

  capFor(managerName: string): number {
    const manager = this.managersInLeague().find((item) => item.name === managerName);
    if (!manager) {
      return 0;
    }
    const budgetItem = this.budget().find((item) => String(item.manager_id) === String(manager.id));
    return Number(budgetItem?.amount) || 0;
  }

  spentBy(managerName: string): number {
    return this.players()
      .filter((player) => player.bidder === managerName)
      .reduce((sum, player) => sum + (player.locked ? Number(player.winning_amount) || 0 : Number(player.amount) || 0), 0);
  }

  remainingBudget(managerName: string): number {
    return this.capFor(managerName) - this.spentBy(managerName);
  }

  isHighBidder(managerName: string): boolean {
    return this.nominatedPlayer()?.bidder === managerName;
  }

  reload(): void {
    const league = this.leagueSeason.selectedLeague();
    const season = this.leagueSeason.selectedSeason();
    const contextKey = this.leagueSeason.contextKey();
    if (contextKey !== this.lastContextKey) {
      this.lastContextKey = contextKey;
      this.lastNominatedId = null;
      this.lastNominatedPlayer = null;
      this.clearFlash();
      this.bidHistory.set([]);
    }

    forkJoin({
      state: this.dataService.getAuctionState(league, season),
      players: this.dataService.getPlayers(league, season),
      managers: this.dataService.getManagersByLeague(league),
      budget: this.dataService.getBudget(league, season),
    }).subscribe({
      next: ({ state, players, managers, budget }) => {
        this.applyNominationTransition(state, players);
        this.auctionState.set(state);
        this.players.set(players);
        this.managers.set(managers || []);
        this.budget.set(budget || []);
        this.remainingMs.set(state.remaining_ms || 0);
        this.bidCooldownMs.set(state.bid_cooldown_remaining_ms || 0);
        this.loaded.set(true);
        this.loadError.set('');
        this.loadBidHistory(state.nominated_player_id, league, season);
      },
      error: () => {
        this.loaded.set(true);
        this.loadError.set('Could not load the draft TV view. Start the auction server and refresh.');
      },
    });
  }

  private loadBidHistory(playerId: string | null, league: string, season: string): void {
    if (!playerId) {
      this.bidHistory.set([]);
      return;
    }
    this.dataService.getBidHistory(league, season, playerId).subscribe({
      next: (history) => this.bidHistory.set(history || []),
      error: () => this.bidHistory.set([]),
    });
  }

  private applyNominationTransition(state: AuctionState, players: Player[]): void {
    const nominated = state.nominated_player;
    if (nominated) {
      this.lastNominatedId = String(nominated.id);
      this.lastNominatedPlayer = players.find((player) => String(player.id) === String(nominated.id)) || nominated;
      this.clearFlash();
      return;
    }

    if (!this.lastNominatedId) {
      return;
    }

    const previousId = this.lastNominatedId;
    const previous =
      players.find((player) => String(player.id) === previousId) || this.lastNominatedPlayer;
    this.lastNominatedId = null;
    this.lastNominatedPlayer = null;

    if (!previous || state.status === 'locked' || !state.nomination_enabled) {
      this.clearFlash();
      return;
    }

    if (previous.locked) {
      this.showSold(previous);
      return;
    }

    this.showUnsold(previous);
  }

  private showSold(player: Player): void {
    this.clearFlashTimer();
    this.unsoldPlayer.set(null);
    this.soldFlash.set({
      player,
      winner: player.bidder || player.owner || 'Unknown',
      amount: Number(player.winning_amount ?? player.amount) || 0,
    });
    this.flashTimer = setTimeout(() => this.clearFlash(), 4000);
  }

  private showUnsold(player: Player): void {
    this.clearFlashTimer();
    this.soldFlash.set(null);
    this.unsoldPlayer.set(player);
    this.flashTimer = setTimeout(() => this.clearFlash(), 4000);
  }

  private clearFlash(): void {
    this.clearFlashTimer();
    this.soldFlash.set(null);
    this.unsoldPlayer.set(null);
  }

  private clearFlashTimer(): void {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
  }
}
