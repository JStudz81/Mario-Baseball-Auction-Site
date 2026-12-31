import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { throwError, Observable } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AuctionItemsService {
  private apiUrl = `${environment.apiUrl}/api/auction-items`;

  constructor(private http: HttpClient) {}

  /**
   * Get all auction items with pagination support
   */
  getAuctionItems(page = 1, limit = 100): Observable<any> {
    return this.http.get<{ data: any[]; meta: any }>(`${this.apiUrl}?page=${page}&limit=${limit}`);
  }

  /**
   * Get a single auction item by ID
   */
  getAuctionItemById(id: number): Observable<any | null> {
    return this.http.get<{ data: any }>(`${this.apiUrl}/${id}`);
  }

  /**
   * Create a new auction item
   * @param player_id - Required: The ID of the player to create auction item for
   * @param current_patch_level - Optional: Current patch level (default: 0)
   * @param description - Optional: Item description
   * @param status - Optional: Status ('available', 'sold', etc.) (default: 'available')
   */
  createAuctionItem(player_id: string, current_patch_level?: number, description?: string, status?: string): Observable<any> {
    return this.http.post<{ id: number; player_id: string; current_patch_level: number; description: string; status: string; created_at: string }>(this.apiUrl, {
      player_id,
      current_patch_level: current_patch_level ?? 0,
      description: description ?? '',
      status: status ?? 'available'
    });
  }

  /**
   * Update an existing auction item
   * @param id - Required: The ID of the auction item to update
   * @param updates - Object containing fields to update (player_id, current_patch_level, description, or status)
   */
  updateAuctionItem(id: number, updates: { [key: string]: any }): Observable<any> {
    return this.http.put<{ id: number; player_id: string; current_patch_level: number; description: string; status: string; updated_at: string }>(`${this.apiUrl}/${id}`, updates);
  }

  /**
   * Delete an auction item
   * @param id - Required: The ID of the auction item to delete
   */
  deleteAuctionItem(id: number): Observable<{ message: string; id: number }> {
    return this.http.delete<{ message: string; id: number }>(`${this.apiUrl}/${id}`);
  }

  /**
   * Helper method to handle API errors globally
   */
  handleError(error: any) {
    if (error?.error) {
      const errorMsg = error.error.error || 'An unknown error occurred';
      return throwError(() => errorMsg);
    }
    return throwError(() => 'Unexpected error');
  }
}
