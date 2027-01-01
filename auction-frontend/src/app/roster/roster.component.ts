import { Component, signal, computed, untracked, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DataService } from '../data-manager.service';
import type { Manager, Player, BudgetItem } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { RealtimeService } from '../services/realtime.service';
import { LeagueSeasonService } from '../services/league-season.service';

export const FIELD_SPOTS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const;
export type FieldSpot = (typeof FIELD_SPOTS)[number];

const FIELD_LABELS: Record<FieldSpot, string> = {
  P: 'Pitcher',
  C: 'Catcher',
  '1B': 'First',
  '2B': 'Second',
  '3B': 'Third',
  SS: 'Short',
  LF: 'Left',
  CF: 'Center',
  RF: 'Right',
};

@Component({
  selector: 'app-roster',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  styleUrl: './roster.component.css',
  templateUrl: './roster.component.html'
})
export class RosterComponent {
  readonly fieldSpots = FIELD_SPOTS;
  readonly fieldLabels = FIELD_LABELS;

  players = signal<Player[]>([]);
  managers = signal<Manager[]>([]);
  budget = signal<BudgetItem[]>([]);
  selectedManagerName = signal('');
  loadError = signal('');
  saveError = signal('');
  playersLoaded = signal(false);
  managersLoaded = signal(false);
  currentUser: AuthService['currentUser'];
  draggingPlayerId = signal<string | null>(null);
  selectedPlayerId = signal<string | null>(null);
  dropTarget = signal<string | null>(null);
  savingLineup = signal(false);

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

  lockedPlayers = computed(() =>
    this.rosterPlayers()
      .filter((player) => player.locked && player.kind !== 'stadium')
      .slice()
      .sort((a, b) => (a.batting_order || 999) - (b.batting_order || 999) || a.name.localeCompare(b.name))
  );

  stadiums = computed(() =>
    this.rosterPlayers().filter((player) => player.kind === 'stadium' && player.locked)
  );

  livePlayers = computed(() => this.rosterPlayers().filter((player) => !player.locked));

  rosterSize = computed(() => this.rosterPlayers().filter((player) => player.kind !== 'stadium').length);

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
    if (!this.leagueSeason.isCurrentSeason()) {
      return false;
    }
    return Boolean(user.is_admin) || user.username === manager.name;
  });

  fieldAssignments = computed(() => {
    const assignments: Record<FieldSpot, Player | null> = {
      P: null, C: null, '1B': null, '2B': null, '3B': null, SS: null, LF: null, CF: null, RF: null,
    };
    const used = new Set<string>();
    for (const player of this.lockedPlayers()) {
      const spot = this.asFieldSpot(player.position);
      if (spot && !assignments[spot]) {
        assignments[spot] = player;
        used.add(String(player.id));
      }
    }
    if (used.size === 0) {
      this.lockedPlayers().slice(0, FIELD_SPOTS.length).forEach((player, index) => {
        assignments[FIELD_SPOTS[index]] = player;
      });
    }
    return assignments;
  });

  benchPlayers = computed(() => {
    const assigned = new Set(
      FIELD_SPOTS.map((spot) => this.fieldAssignments()[spot]).filter(Boolean).map((player) => String(player!.id))
    );
    return this.lockedPlayers().filter((player) => !assigned.has(String(player.id)));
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
      untracked(() => {
        if (this.draggingPlayerId()) {
          return;
        }
        this.loadLeagueData();
      });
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
    this.selectedPlayerId.set(null);
    this.loadRoster();
  }

  navigateToAuction(): void {
    this.router.navigate(['/auction']);
  }

  asFieldSpot(value: string | null | undefined): FieldSpot | null {
    if (!value) {
      return null;
    }
    const spot = value.trim().toUpperCase() as FieldSpot;
    return FIELD_SPOTS.includes(spot) ? spot : null;
  }

  playerSpot(player: Player): string {
    for (const spot of FIELD_SPOTS) {
      if (this.fieldAssignments()[spot] && String(this.fieldAssignments()[spot]!.id) === String(player.id)) {
        return spot;
      }
    }
    return 'Bench';
  }

  isSelected(player: Player | null | undefined): boolean {
    return Boolean(player && this.selectedPlayerId() === String(player.id));
  }

  isDragging(player: Player | null | undefined): boolean {
    return Boolean(player && this.draggingPlayerId() === String(player.id));
  }

  canDrag(player: Player | null | undefined): boolean {
    return Boolean(player?.locked && this.canEditRoles());
  }

  selectPlayer(player: Player, event?: Event): void {
    event?.stopPropagation();
    if (!this.canDrag(player)) {
      return;
    }
    this.selectedPlayerId.update((current) => current === String(player.id) ? null : String(player.id));
  }

  onBattingClick(player: Player, index: number): void {
    const selected = this.selectedPlayerId();
    if (selected && selected !== String(player.id) && this.canEditRoles()) {
      this.moveBattingOrder(selected, index);
      return;
    }
    this.selectPlayer(player);
  }

  onSpotPlayerClick(player: Player, spot: FieldSpot | 'bench', event: Event): void {
    event.stopPropagation();
    const selected = this.selectedPlayerId();
    if (selected && selected !== String(player.id) && this.canEditRoles()) {
      this.assignFieldSpot(selected, spot);
      return;
    }
    this.selectPlayer(player);
  }

  onDragStart(event: DragEvent, player: Player | null | undefined): void {
    if (!player || !this.canDrag(player)) {
      event.preventDefault();
      return;
    }
    this.draggingPlayerId.set(String(player.id));
    this.selectedPlayerId.set(String(player.id));
    event.dataTransfer?.setData('text/plain', String(player.id));
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  onDragEnd(): void {
    this.draggingPlayerId.set(null);
    this.dropTarget.set(null);
  }

  onDragOver(event: DragEvent, target: string): void {
    if (!this.canEditRoles() || !this.draggingPlayerId()) {
      return;
    }
    event.preventDefault();
    this.dropTarget.set(target);
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  onDragLeave(target: string): void {
    if (this.dropTarget() === target) {
      this.dropTarget.set(null);
    }
  }

  onDropOrder(event: DragEvent, index: number): void {
    event.preventDefault();
    const playerId = this.draggingPlayerId() || this.selectedPlayerId();
    this.dropTarget.set(null);
    this.draggingPlayerId.set(null);
    if (playerId) {
      this.moveBattingOrder(playerId, index);
    }
  }

  onDropSpot(event: DragEvent, spot: FieldSpot | 'bench'): void {
    event.preventDefault();
    const playerId = this.draggingPlayerId() || this.selectedPlayerId();
    this.dropTarget.set(null);
    this.draggingPlayerId.set(null);
    if (playerId) {
      this.assignFieldSpot(playerId, spot);
    }
  }

  onOrderClick(index: number): void {
    const playerId = this.selectedPlayerId();
    if (playerId) {
      this.moveBattingOrder(playerId, index);
    }
  }

  onSpotClick(spot: FieldSpot | 'bench'): void {
    const playerId = this.selectedPlayerId();
    if (playerId) {
      this.assignFieldSpot(playerId, spot);
    }
  }

  toggleCaptain(player: Player, event?: Event): void {
    event?.stopPropagation();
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

  private moveBattingOrder(playerId: string, targetIndex: number): void {
    if (!this.canEditRoles()) {
      return;
    }
    const order = this.lockedPlayers().slice();
    const fromIndex = order.findIndex((player) => String(player.id) === playerId);
    if (fromIndex < 0) {
      return;
    }
    const [moved] = order.splice(fromIndex, 1);
    const insertAt = Math.max(0, Math.min(targetIndex, order.length));
    if (fromIndex === insertAt) {
      this.selectedPlayerId.set(null);
      return;
    }
    order.splice(insertAt, 0, moved);
    this.applyLineup(order, this.currentPositions());
  }

  private assignFieldSpot(playerId: string, spot: FieldSpot | 'bench'): void {
    if (!this.canEditRoles()) {
      return;
    }
    const player = this.lockedPlayers().find((item) => String(item.id) === playerId);
    if (!player) {
      return;
    }
    const positions = this.currentPositions();
    const previousSpot = FIELD_SPOTS.find((item) => this.fieldAssignments()[item] && String(this.fieldAssignments()[item]!.id) === playerId) || null;
    if (spot === 'bench') {
      positions[playerId] = null;
      this.applyLineup(this.lockedPlayers(), positions);
      return;
    }
    const occupant = this.fieldAssignments()[spot];
    positions[playerId] = spot;
    if (occupant && String(occupant.id) !== playerId) {
      positions[String(occupant.id)] = previousSpot;
    }
    this.applyLineup(this.lockedPlayers(), positions);
  }

  private currentPositions(): Record<string, string | null> {
    const positions: Record<string, string | null> = {};
    for (const player of this.lockedPlayers()) {
      positions[String(player.id)] = null;
    }
    for (const spot of FIELD_SPOTS) {
      const player = this.fieldAssignments()[spot];
      if (player) {
        positions[String(player.id)] = spot;
      }
    }
    return positions;
  }

  private applyLineup(order: Player[], positions: Record<string, string | null>): void {
    const live = this.livePlayers();
    const nextLocked = order.map((player, index) => ({
      ...player,
      batting_order: index + 1,
      position: positions[String(player.id)] ?? null,
    }));
    this.players.set([...nextLocked, ...live]);
    this.selectedPlayerId.set(null);
    this.persistLineup(nextLocked, positions);
  }

  private persistLineup(order: Player[], positions: Record<string, string | null>): void {
    const managerName = this.selectedManagerName();
    if (!managerName) {
      return;
    }
    this.saveError.set('');
    this.savingLineup.set(true);
    this.dataService.saveRosterLineup(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason(),
      managerName,
      {
        batting_order: order.map((player) => player.id),
        positions,
      }
    ).subscribe({
      next: (result) => {
        this.players.set(result.players);
        this.savingLineup.set(false);
      },
      error: (error) => {
        this.savingLineup.set(false);
        this.saveError.set(error?.error?.error || 'Could not save lineup.');
        this.loadRoster();
      },
    });
  }

  private loadLeagueData(): void {
    this.loadManagers();
    this.loadBudget();
  }

  private loadManagers(): void {
    this.dataService.getManagersByLeague(
      this.leagueSeason.selectedLeague(),
      this.leagueSeason.selectedSeason()
    ).subscribe({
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
