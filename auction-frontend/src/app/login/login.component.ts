import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../services/auth.service';

@Component({
  imports: [FormsModule, ReactiveFormsModule, CommonModule],
  selector: 'app-login',
  styleUrl: './login.css',
  templateUrl: './login.html',
})
export class Login {
  loginForm: any = {
    name: '',
    email: '',
    password: '',
    team: ''
  };
  
  errorMessage: string | null = null;
  isLoading: boolean = false;
  showRegistrationForm: boolean = false;

  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  async login(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = null;
    
    const result = await this.authService.login(
      this.loginForm.email,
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
    if (!this.loginForm.name || !this.loginForm.email || !this.loginForm.password || !this.loginForm.team) {
      this.errorMessage = 'All fields are required';
      return;
    }

    const result = await this.authService.register(
      this.loginForm.name,
      this.loginForm.email,
      this.loginForm.password,
      this.loginForm.team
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
    this.loginForm = { name: '', email: '', password: '', team: '' };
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

