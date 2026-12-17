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
    username: '',
    password: '',
    team: ''
  };
  
  errorMessage: string | null = null;
  isLoading: boolean = false;

  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  login(): void {
    this.isLoading = true;
    this.errorMessage = null;
    
    // Mock authentication logic
    if (this.loginForm.password.length >= 6 && 
        (this.loginForm.team === 'Auction Team' || !this.loginForm.team)) {
      
      const mockUser: any = {
        name: this.loginForm.username,
        team: this.loginForm.team || 'Default Team',
        token: 'mock-jwt-token-' + Date.now()
      };
      
      this.authService.setMockUser(mockUser);
      
      // Navigate to dashboard after successful login
      this.router.navigate(['/auction']);
    } else {
      this.errorMessage = 'Invalid credentials. Password must be at least 6 characters.';
    }
    
    this.isLoading = false;
  }

  logout(): void {
    this.authService.logout();
    this.loginForm = { username: '', password: '', team: '' };
    this.errorMessage = null;
    // Navigate back to login after logout
    setTimeout(() => {
      this.router.navigate(['/login']);
    }, 500);
  }
}

