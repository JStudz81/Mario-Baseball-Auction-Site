import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { AuthService } from '../services/auth.service';
import { DataService, League } from '../data-manager.service';

@Component({
  imports: [FormsModule, CommonModule],
  selector: 'app-login',
  styleUrl: './login.css',
  templateUrl: './login.html',
})
export class Login {
  loginForm = {
    username: '',
    password: '',
    team: '',
    league: ''
  };

  errorMessage: string | null = null;
  isLoading = false;
  showRegistrationForm = false;
  leagues: League[] = [];

  constructor(
    public authService: AuthService,
    private dataService: DataService,
    private router: Router
  ) {
    this.dataService.getLeagues().subscribe({
      next: (leagues) => {
        this.leagues = leagues || [];
      },
      error: () => {
        this.errorMessage = 'Could not load leagues. Start the auction server and refresh.';
      }
    });
  }

  async login(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = null;

    const result = await this.authService.login(
      this.loginForm.username,
      this.loginForm.password
    );

    if (result.success) {
      this.router.navigate(['/home']);
    } else {
      this.errorMessage = result.error || 'Invalid credentials';
    }

    this.isLoading = false;
  }

  async register(): Promise<void> {
    this.errorMessage = null;
    if (!this.loginForm.username || !this.loginForm.password || !this.loginForm.team || !this.loginForm.league) {
      this.errorMessage = 'All fields are required';
      return;
    }

    this.isLoading = true;
    const result = await this.authService.register(
      this.loginForm.username,
      this.loginForm.password,
      this.loginForm.team,
      this.loginForm.league
    );

    if (result.success) {
      this.router.navigate(['/home']);
    } else {
      this.errorMessage = result.error || 'Registration failed';
    }

    this.isLoading = false;
  }

  logout(): void {
    this.authService.logout();
    this.loginForm = { username: '', password: '', team: '', league: '' };
    this.errorMessage = null;
  }

  get isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }
}
