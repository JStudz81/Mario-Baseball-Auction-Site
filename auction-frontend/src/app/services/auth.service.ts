import { Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';

const BACKEND_URL = environment.apiUrl;
const TOKEN_KEY = 'auction_user_token';
const USER_KEY = 'user';

export interface User {
  id: number;
  username: string;
  team: string;
  league: string;
  token: string;
  is_admin?: boolean;
  manager_id?: string | null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly currentUser = signal<User | null>(this.readStoredUser());

  async login(username: string, password: string): Promise<{ success: boolean; user?: User; error?: string }> {
    try {
      const response = await fetch(`${BACKEND_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        return { success: false, error: data.error || 'Login failed' };
      }
      const user = this.persistSession(data.user, data.token);
      return { success: true, user };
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
      if (!response.ok) {
        return { success: false, error: data.error || 'Registration failed' };
      }
      const user = this.persistSession(data.user, data.token);
      return { success: true, user };
    } catch (error) {
      console.error('Register error:', error);
      return { success: false, error: 'Connection error. Please check if the backend is running.' };
    }
  }

  async loginWithUsername(username: string, password: string) {
    return this.login(username, password);
  }

  logout(): void {
    this.currentUser.set(null);
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  getCurrentUser(): User | null {
    return this.currentUser();
  }

  isLoggedIn(): boolean {
    return !!this.currentUser();
  }

  private persistSession(rawUser: Omit<User, 'token'>, token: string): User {
    const user: User = { ...rawUser, token };
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
      token,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }));
    this.currentUser.set(user);
    return user;
  }

  private readStoredUser(): User | null {
    try {
      const rawUser = sessionStorage.getItem(USER_KEY);
      const rawToken = sessionStorage.getItem(TOKEN_KEY);
      if (!rawUser || !rawToken) {
        return null;
      }
      const tokenData = JSON.parse(rawToken);
      if (tokenData.expiresAt && new Date(tokenData.expiresAt) < new Date()) {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
        return null;
      }
      const storedUser = JSON.parse(rawUser);
      return { ...storedUser, token: tokenData.token || storedUser.token };
    } catch (error) {
      console.error('Error parsing session storage:', error);
      return null;
    }
  }
}
