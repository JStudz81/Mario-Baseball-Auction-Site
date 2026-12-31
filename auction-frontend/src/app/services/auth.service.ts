import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { environment } from '../../environments/environment';

const BACKEND_URL = environment.apiUrl;

export interface User {
  id: number;
  username: string;
  team: string;
  league: string;
  token: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public readonly currentUser$ = this.currentUserSubject.asObservable();

  private STORAGE_KEY = 'auction_user_token';

  constructor() {}

  async login(username: string, password: string): Promise<{ success: boolean; user?: User; error?: string }> {
    try {
      const response = await fetch(`${BACKEND_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();
      
      if (response.ok) {
        const user = data.user as User;
        this.currentUserSubject.next(user);
        
        sessionStorage.setItem('user', JSON.stringify(user));
        // Store token in sessionStorage for persistence across page reloads
        sessionStorage.setItem(this.STORAGE_KEY, JSON.stringify({
          token: data.token,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        }));
        
        return { success: true, user };
      } else {
        return { success: false, error: data.error || 'Login failed' };
      }
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: 'Connection error. Please check if the backend is running.' };
    }
  }

  async register(username: string, password: string, team: string, league: string): Promise<{
    success: boolean; user?: User; error?: string
  }> {
    try {
      const response = await fetch(`${BACKEND_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, team, league }),
      });

      const data = await response.json();
      
      if (response.ok) {
        this.currentUserSubject.next(data.user);
        return { success: true, user: data.user };
      } else {
        return { success: false, error: data.error || 'Registration failed' };
      }
    } catch (error) {
      console.error('Register error:', error);
      return { success: false, error: 'Connection error. Please check if the backend is running.' };
    }
  }

  async loginWithUsername(username: string, password: string): Promise<{
    success: boolean; user?: User; error?: string
  }> {
    try {
      const response = await fetch(`${BACKEND_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();
      
      if (response.ok) {
        const user = data.user as User;
        this.currentUserSubject.next(user);
        
        sessionStorage.setItem('user', JSON.stringify(user));

        // Store token in sessionStorage for persistence across page reloads
        sessionStorage.setItem(this.STORAGE_KEY, JSON.stringify({
          token: data.token,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        }));
        
        return { success: true, user };
      } else {
        return { success: false, error: data.error || 'Login failed' };
      }
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: 'Connection error. Please check if the backend is running.' };
    }
  }

  logout(): void {
    this.currentUserSubject.next(null);
    sessionStorage.removeItem(this.STORAGE_KEY);
  }

  getCurrentUser(): User | null {
    const stored = sessionStorage.getItem(this.STORAGE_KEY);
    const rawUser = sessionStorage.getItem('user');
    const storedUser = rawUser ? JSON.parse(rawUser) : null;
    
    // Get the current user from behavior subject (set during login/register)
    const currentUser = storedUser;
    
    // If we have a user in memory, return it with merged token data
    if (currentUser) {
      const tokenData = JSON.parse(stored || '{}');
      return { ...currentUser, token: tokenData.token };
    }
    
    // No user in memory - check session storage for recovery
    if (!stored) {
      return null;
    }

    try {
      const tokenData = JSON.parse(stored);
      
      // Verify token hasn't expired
      const expiresAt = new Date(tokenData.expiresAt);
      if (new Date() > expiresAt) {
        this.logout();
        return null;
      }
      
      // Token exists but user is not in behavior subject (edge case)
      // This shouldn't happen in normal flow, but handle it gracefully
      return { id: 0, username: '', team: '', league: '', token: tokenData.token };
    } catch (error) {
      console.error('Error parsing session storage:', error);
      this.logout();
      return null;
    }
  }
}


