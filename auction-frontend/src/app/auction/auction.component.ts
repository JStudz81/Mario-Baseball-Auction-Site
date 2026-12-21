import { Component, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../data-manager.service';
import { AuthService } from '../services/auth.service';
import { FormsModule } from '@angular/forms';

// Import the Manager type from data-manager.service to avoid type conflicts
import type { Manager } from '../data-manager.service';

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
  manager_id: string; // Changed to string to match the API response from data-manager.service.ts
  team_name?: string;
  amount: number;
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

  public getManagerBudget(managerId: string | number): number {
    // Handle both string and number IDs (for compatibility with API)
    const budgetItem = this.budget()?.find((b: BudgetItem) => b.manager_id.toString() === managerId.toString());
    return budgetItem?.amount || 0;
  }

  // Bid handler for opening dialog (auto-populates inputs)
  showBidDialog(player: Player): void {
    console.log('Opening bid dialog for:', player.name);
    this.selectedPlayer.set(player);
    
    // Set default bid amount if no existing bidder (first-time bid)
    if (!player.bidder) {
      const dialog = document.getElementById('bid-dialog') as HTMLDialogElement;
      const amountInput = document.getElementById('dialog-amount') as HTMLInputElement;
      if (dialog && amountInput) {
        // Set default to current value + $100 or just $100 if null
        const baseAmount = player.amount || 0;
        const defaultBid = baseAmount > 0 ? baseAmount + 100 : 100;
        amountInput.value = defaultBid.toString();
      }
    }
    
    const dialog = document.getElementById('bid-dialog') as HTMLDialogElement;
    if (dialog) {
      dialog.showModal();
    }
  }

  placeBid(): void {
    const dialog = document.getElementById('bid-dialog') as HTMLDialogElement;
    const bidderSelect = document.getElementById('dialog-bidder') as HTMLSelectElement;
    const amountInput = document.getElementById('dialog-amount') as HTMLInputElement;
    
    // Get the selected values
    const bidderName = bidderSelect?.value || '';
    const bidAmount = parseFloat(amountInput?.value) || 0;
    
    if (!bidderName || !this.selectedPlayer()) {
      console.error('Cannot place bid: missing bidder name or selected player');
      return;
    }

    // Check budget constraint
    const managerIndex = this.managers().findIndex((m: Manager) => m.name === bidderName);
    if (managerIndex !== -1) {
      const managerId = this.managers()[managerIndex].id;
      const budgetItem = this.budget()?.find((b: BudgetItem) => b.manager_id === managerId);
      const managerBudget = budgetItem?.amount || 0;
      
      // Find current total spent on players for this manager
      const currentSpent = this.players()
        .filter(p => p.bidder === bidderName)
        .reduce((sum, p) => sum + p.amount, 0);
      
      if (currentSpent + bidAmount > managerBudget) {
        console.error(`Manager ${bidderName} exceeded budget`);
        alert(`Cannot place this bid. Manager ${bidderName} has exceeded their budget.`);
        return;
      }
    }

    // Find and update the player in the signal array
    const playersArray = this.players();
    let playerIndex = -1;
    
    for (let i = 0; i < playersArray.length; i++) {
      if (playersArray[i].id === this.selectedPlayer()?.id) {
        playerIndex = i;
        break;
      }
    }
    
    if (playerIndex !== -1) {
      const player = playersArray[playerIndex];
      // Update the player with new bid info
      const updatedPlayer = { ...player, bidder: bidderName, amount: bidAmount };
      
      // Create a new array with updated player and update signal
      this.players.set([...playersArray.slice(0, playerIndex), updatedPlayer, ...playersArray.slice(playerIndex + 1)]);
      
      console.log(`Bid placed successfully! Player ${player.name} is now owned by ${bidderName} for $${bidAmount}`);
      alert(`Congratulations! Successfully bid $${bidAmount} on ${player.name} (${player.code}) to ${bidderName}!`);
      
      // Close the dialog after a short delay to see the alert
      setTimeout(() => {
        if (dialog) {
          dialog.close();
          this.selectedPlayer.set(undefined);
        }
      }, 1500);
    }
  }

  managerBudget(bidderName: string): number {
    const managerIndex = this.managers().findIndex((m: Manager) => m.name === bidderName);
    if (managerIndex === -1) return 0;
    
    const managerId = this.managers()[managerIndex].id;
    const budgetItem = this.budget()?.find((b: BudgetItem) => b.manager_id === managerId);
    return budgetItem?.amount || 0;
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