
import { ChangeDetectorRef, Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { DataManagerService } from './data-manager';

@Component({
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html'
})
export class AppComponent {
  protected readonly title = signal('auction-frontend');

  constructor(private dataService: DataManagerService, private cdr: ChangeDetectorRef) {}

  ngOnInit() {
    this.dataService.getPlayers().subscribe(data => {
      this.players = data;
      this.cdr.detectChanges()
    });
    this.dataService.getBudget().subscribe(data => {
      console.log(data)
      this.budget = data;
      this.cdr.detectChanges()
    });
    this.dataService.getLeagues().subscribe(data => {
      this.leagues = data;
      this.cdr.detectChanges()
    });
    this.dataService.getManagers().subscribe(data => {
      this.managers = data;
      this.cdr.detectChanges()
    });
    this.dataService.getPatches().subscribe(data => {
      this.patches = data;
      this.cdr.detectChanges()
    });
    
  }

  players: any[] = [];
  budget: any[] = [];
  leagues: any[] = [];
  managers: any[] = [];
  patches: any[] = [];
  searchQuery = signal(''); // Add signal for search query

  public getManagerBudget(managerId: any): any {
    console.log('fart')
    const budgetItem = this.budget?.find(b => b.manager_id === managerId);
    console.log(budgetItem);
  
    return budgetItem?.amount; // Safely return budget or undefined
  }

  public get filteredPlayers(): any[] {
    const query = this.searchQuery()?.toLowerCase() || '';
    
    if (!query) {
      return this.players;
    }
    
    return this.players.filter((player: any) => 
      player.name?.toLowerCase().includes(query) ||
      player.code?.toLowerCase().includes(query) ||
      player.number?.toString().includes(query)
    );
  }
}
