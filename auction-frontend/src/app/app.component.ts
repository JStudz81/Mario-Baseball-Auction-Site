import { Component } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { BidService } from './services/bid.service';
import { AuthService } from './services/auth.service';
import { LeagueSeasonService } from './services/league-season.service';
import { RealtimeService } from './services/realtime.service';

@Component({
  selector: 'app-root',
  styleUrl: './app.component.css',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FormsModule],
  templateUrl: './app.component.html',
})
export class AppComponent {
  resetError = '';

  constructor(
    private router: Router,
    private bidService: BidService,
    public authService: AuthService,
    public leagueSeason: LeagueSeasonService,
    private realtimeService: RealtimeService
  ) {}

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  resetBids(): void {
    this.resetError = '';
    this.bidService.resetBids().subscribe({
      next: () => {
        this.realtimeService.bump();
      },
      error: (error) => {
        this.resetError = error?.error?.error || 'Could not reset this draft.';
      },
    });
  }
}
