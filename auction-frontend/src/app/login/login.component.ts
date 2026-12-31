import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../services/auth.service';
import { environment } from '../../environments/environment';

@Component({
  imports: [FormsModule, ReactiveFormsModule, CommonModule],
  selector: 'app-login',
  styleUrl: './login.css',
  templateUrl: './login.html',
})
export class Login {
  loginForm: any = {
    username: '',
    password: '',
    team: '',
    league: ''
  };
  
  errorMessage: string | null = null;
  isLoading: boolean = false;
  showRegistrationForm: boolean = false;
  leagues: string[] = [];
  teamsForLeagues: Record<string, string[]> = {};

  private apiUrl = environment.apiUrl;

  constructor(
    private authService: AuthService,
    private router: Router
  ) {
    // Fetch available leagues on init
    this.loadLeagues();
  }

  async loadLeagues(): Promise<void> {
    try {
      const response = await fetch(this.apiUrl + '/leagues');
      if (response.ok) {
        const data = await response.json();
        this.leagues = data.map((l: any) => l.label);
      }
    } catch (error) {
      console.error('Failed to load leagues:', error);
    }
  }

  async loadTeamsForLeague(league: string): Promise<void> {
    try {
      const response = await fetch(this.apiUrl +  `/leagues/${encodeURIComponent(league)}/managers`);
      if (response.ok) {
        const data = await response.json();
        this.leaguesTeams[league] = data.map((m: any) => m.team).filter((t: string) => t);
      }
    } catch (error) {
      console.error('Failed to load teams for league:', error);
    }
  }

  leaguesTeams: Record<string, string[]> = {};

  async login(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = null;
    
    const result = await this.authService.login(
      this.loginForm.username,
      this.loginForm.password
    );
    
    if (result.success) {
      // Navigate to dashboard after successful login
      setTimeout(() => {
        this.router.navigate(['/auction']);
      }, 500);
    } else {
      this.errorMessage = result.error || 'Invalid credentials';
    }
    
    this.isLoading = false;
  }

  async register(): Promise<void> {
    if (!this.loginForm.username || !this.loginForm.password || !this.loginForm.team || !this.loginForm.league) {
      this.errorMessage = 'All fields are required';
      return;
    }

    // Load teams for the selected league to populate the team dropdown
    await this.loadTeamsForLeague(this.loginForm.league);

    const result = await this.authService.register(
      this.loginForm.username,
      this.loginForm.password,
      this.loginForm.team,
      this.loginForm.league
    );
    
    if (result.success) {
      this.router.navigate(['/auction']);
    } else {
      this.errorMessage = result.error || 'Registration failed';
    }
    
    this.isLoading = false;
  }

  logout(): void {
    this.authService.logout();
    this.loginForm = { username: '', password: '', team: '', league: '' };
    this.errorMessage = null;
    // Navigate back to login after logout
    setTimeout(() => {
      this.router.navigate(['/login']);
    }, 500);
  }

  navigateToAuction(): void {
    this.router.navigate(['/auction']);
  }
  
  get isLoggedIn(): boolean {
    return !!this.authService.getCurrentUser();
  }
}

