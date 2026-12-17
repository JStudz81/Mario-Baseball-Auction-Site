import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AuctionItemsService {
  private apiUrl = '/api/auction-items'; // Update this URL to match your backend endpoint

  constructor(private http: HttpClient) {}

  getAuctionItems(): Observable<any[]> {
    return this.http.get<any[]>(this.apiUrl);
  }
}
