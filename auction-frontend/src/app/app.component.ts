import { Component } from '@angular/core';
import { RouterOutlet, Router } from '@angular/router';
import { BidService } from './services/bid.service';
import { DataService } from './data-manager.service';

@Component({
  selector: 'app-root',
  styleUrl: './app.component.css',
  imports: [RouterOutlet],
  template: `
    <header class="top">
      <div class="brand">
        <svg class="ball" viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r="28" fill="#fffdf8" />
          <path d="M16 20c10 7 14 12 14 20M48 20c-10 7-14 12-14 20" fill="none" stroke="#c4553a" stroke-width="3" stroke-linecap="round" />
          <path d="M18 26c2 1 2 1 0 2M22 32c2 1 2 1 0 2M26 38c2 1 2 1 0 2M46 26c-2 1-2 1 0 2M42 32c-2 1-2 1 0 2M38 38c-2 1-2 1 0 2" fill="none" stroke="#c4553a" stroke-width="2" stroke-linecap="round" />
        </svg>
        <div>
          <p class="eyebrow">Mario Superstar Baseball</p>
          <h1>Auction Draft 2027</h1>
        </div>
      </div>
      <nav class="league-tabs" id="league-tabs" aria-label="Leagues"></nav>
      <div class="header-actions">
        <button type="button" id="roster-btn" class="btn ghost" (click)="navigateToRoster()">Roster</button>
        <button type="button" id="auction-btn" class="btn ghost" (click)="navigateToAuction()">Auction</button>
        <button type="button" id="sign-in-btn" class="btn solid" (click)="navigateToLogin()">Sign In</button>
        <button type="button" id="undo-btn" class="btn ghost" disabled>Undo</button>
        <button type="button" id="export-btn" class="btn ghost">Export</button>
        <button type="button" id="import-btn" class="btn ghost">Import</button>
        <button type="button" id="reset-btn" class="btn danger" (click)="resetBids()">Reset league</button>
        <input type="file" id="import-file" accept="application/json" hidden />
      </div>
    </header>
    <router-outlet/>
  `
})
export class AppComponent {
  navigateToLogin(): void {
    this.router.navigate(['/login']);
  }

  navigateToAuction(): void {
    this.router.navigate(['/auction']);
  }

  navigateToRoster(): void {
    this.router.navigate(['/roster']);
  }

  constructor(private router: Router, private bidService: BidService, private dataService: DataService){

  };

  private resetBids() {
    this.bidService.resetBids().subscribe(res => {
      console.log('League Reset');
    });
  }
}
