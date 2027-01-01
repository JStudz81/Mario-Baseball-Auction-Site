import { Injectable, effect, signal, untracked } from '@angular/core';
import { DataService, type Player } from '../data-manager.service';
import { AuthService } from './auth.service';
import { LeagueSeasonService } from './league-season.service';
import { RealtimeService } from './realtime.service';

export interface OutbidAlert {
  playerId: string;
  playerName: string;
  bidder: string;
  amount: number;
}

@Injectable({ providedIn: 'root' })
export class OutbidAlertService {
  readonly alerts = signal<OutbidAlert[]>([]);
  private heldByPlayer = new Map<string, string>();
  private baselineReady = false;
  private lastContextKey = '';
  private lastUsername = '';
  private audioContext: AudioContext | null = null;
  private dismissTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private dataService: DataService,
    private authService: AuthService,
    private leagueSeason: LeagueSeasonService,
    private realtimeService: RealtimeService
  ) {
    effect(() => {
      this.leagueSeason.contextKey();
      this.realtimeService.revision();
      this.authService.currentUser();
      untracked(() => this.refresh());
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', () => {
        void this.audioContext?.resume();
      });
    }
  }

  dismiss(playerId: string): void {
    this.alerts.update((items) => items.filter((item) => item.playerId !== playerId));
    const timer = this.dismissTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      this.dismissTimers.delete(playerId);
    }
  }

  private refresh(): void {
    const user = this.authService.currentUser();
    const contextKey = this.leagueSeason.contextKey();
    const username = user?.username || '';

    if (!user) {
      this.resetBaseline();
      this.alerts.set([]);
      return;
    }

    if (contextKey !== this.lastContextKey || username !== this.lastUsername) {
      this.resetBaseline();
      this.lastContextKey = contextKey;
      this.lastUsername = username;
    }

    this.dataService.getPlayers(this.leagueSeason.selectedLeague(), this.leagueSeason.selectedSeason()).subscribe({
      next: (players) => this.detectOutbids(players, username),
    });
  }

  private detectOutbids(players: Player[], username: string): void {
    const nextHeld = new Map<string, string>();
    const outbids: OutbidAlert[] = [];

    for (const player of players) {
      const holder = player.locked ? player.owner : player.bidder;
      if (holder) {
        nextHeld.set(String(player.id), holder);
      }
      if (!this.baselineReady) {
        continue;
      }
      const previous = this.heldByPlayer.get(String(player.id));
      if (previous === username && holder && holder !== username) {
        outbids.push({
          playerId: String(player.id),
          playerName: player.name,
          bidder: holder,
          amount: player.locked ? Number(player.winning_amount) || Number(player.amount) || 0 : Number(player.amount) || 0,
        });
      }
    }

    this.heldByPlayer = nextHeld;
    this.baselineReady = true;

    if (outbids.length === 0) {
      return;
    }

    this.playAlertSound();
    for (const alert of outbids) {
      this.alerts.update((items) => [...items.filter((item) => item.playerId !== alert.playerId), alert]);
      const existing = this.dismissTimers.get(alert.playerId);
      if (existing) {
        clearTimeout(existing);
      }
      this.dismissTimers.set(alert.playerId, setTimeout(() => this.dismiss(alert.playerId), 7000));
    }
  }

  private resetBaseline(): void {
    this.heldByPlayer = new Map();
    this.baselineReady = false;
  }

  private playAlertSound(): void {
    try {
      const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        return;
      }
      this.audioContext ??= new AudioCtx();
      const context = this.audioContext;
      if (context.state === 'suspended') {
        void context.resume();
      }
      const now = context.currentTime;
      this.beep(context, now, 880, 0.12);
      this.beep(context, now + 0.16, 660, 0.16);
    } catch {
      // Browsers may block audio until a user gesture; the toast still appears.
    }
  }

  private beep(context: AudioContext, start: number, frequency: number, duration: number): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }
}
