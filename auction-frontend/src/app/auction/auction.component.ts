import { Component, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { FormsModule } from '@angular/forms';

export interface Player {
  id: number;
  name: string;
  code: string;
  number: number;
  image: string;
  bidder: string | null;
  amount: number;
}

export interface BudgetItem {
  manager_id: number;
  team_name: string;
  amount: number;
}

export interface Manager {
  id: number;
  name: string;
}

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
  selectedPlayer = signal<Player | undefined>(undefined);
  filteredPlayers = computed(() => {
    const query = this.searchQuery() || '';
    let filtered: Player[] = [];

    if (query) {
      filtered = this.players().filter((player) => 
        player.name?.toLowerCase().includes(query) ||
        player.code?.toLowerCase().includes(query) ||
        player.number.toString().includes(query)
      );
    } else {
      filtered = this.players();
    }

    // Sort by bid amount (descending)
    return [...filtered].sort((a, b) => b.amount - a.amount);
  });
  searchQuery = signal('');

  constructor(private dataService: DataService, private authService: AuthService) {}

  ngOnInit(): void {
    this.dataService.getPlayers().subscribe((data: Player[]) => {
      this.players.set(data);
      this.loadManagers();
    });
    
    this.dataService.getBudget().subscribe((data: BudgetItem[]) => {
      this.budget.set(data);
    });

    this.dataService.getLeagues().subscribe(() => {
      // Leagues data loaded
    });

    this.dataService.getManagers().subscribe((data: Manager[]) => {
      this.managers.set(data);
    });
  }

  loadManagers(): void {
    // Load managers from data service
    this.dataService.getManagers().subscribe((managers: Manager[]) => {
      this.managers.set(managers);
    });
  }

  public getManagerBudget(managerId: number): number {
    const budgetItem = this.budget()?.find((b: BudgetItem) => b.manager_id === managerId);
    return budgetItem?.amount || 0;
  }

  // Bid handlers
  showBidDialog(player: Player): void {
    console.log('Opening bid dialog for:', player.name);
    this.selectedPlayer.set(player);
    const dialog = document.getElementById('bid-dialog') as HTMLDialogElement;
    if (dialog) {
      dialog.showModal();
    }
  }

  placeBid(playerId: number, newAmount: number, bidderName: string): void {
    const playerIndex = this.players().findIndex((p: Player) => p.id === playerId);
    if (playerIndex === -1) return;

    // Verify budget for existing bidder
    let canAfford = true;
    const currentPlayer = this.players()[playerIndex];
    if (currentPlayer.bidder !== null) {
      const currentBudget = this.managerBudget(currentPlayer.bidder);
      if (newAmount > currentBudget) {
        canAfford = false;
      }
    }

    if (!canAfford) {
      alert('Insufficient budget for this bid');
      return;
    }

    // Update player bid and bidder
    const updatedPlayers: Player[] = [...this.players()];
    updatedPlayers[playerIndex].bidder = bidderName;
    updatedPlayers[playerIndex].amount = newAmount;
    this.players.set(updatedPlayers);

    // Filter players again to reflect changes - the computed will handle this automatically
    
    // Update budget display
    console.log('Player awarded to:', bidderName, 'at amount', newAmount);
  }

  managerBudget(bidderName: string): number {
    const managerIndex = this.managers().findIndex((m: Manager) => m.name === bidderName);
    if (managerIndex === -1) return 0;
    
    const budgetItem = this.budget()?.find((b: BudgetItem) => b.manager_id === managerIndex);
    return budgetItem?.amount || 0;
  }

  // Helper to get manager name from player bidder
  managerNameForPlayer(player: Player): string {
    const manager = this.managers().find(m => m.name === player.bidder);
    return manager ? manager.name : '';
  }

  onBidderChange(event: Event): void {
    const bidder = (event.target as HTMLSelectElement).value;
    console.log('Selected bidder:', bidder);
  }

  onAmountChange(event: Event): void {
    const amount = parseFloat((event.target as HTMLInputElement).value) || 0;
    console.log('Amount changed to:', amount);
  }

  adjustBid(step: number): void {
    const input = document.getElementById('dialog-amount') as HTMLInputElement;
    if (input) {
      let current = parseFloat(input.value) || 0;
      input.value = (current + step).toString();
    }
  }

  updateSearchQuery($event: Event): void {
    const input = $event.target as HTMLInputElement;
    this.searchQuery.set(input.value);
  }

  cancelBid(): void {
    const dialog = document.getElementById('bid-dialog') as HTMLDialogElement;
    if (dialog) {
      dialog.close();
    }
  }
}