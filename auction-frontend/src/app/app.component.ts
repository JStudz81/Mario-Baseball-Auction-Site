import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AuctionItemsService {
  private apiUrl = 'http://localhost:3000'; // Adjust this URL based on your backend endpoint

  constructor(private http: HttpClient) {}

  getBudget(): Observable<any[]> {
    return this.http.get<any[]>(this.apiUrl + "/budget");
  }

  getPlayers(): Observable<any[]> {
    return this.http.get<any[]>(this.apiUrl + "/players");
  }

  getLeagues(): Observable<any[]> {
    return this.http.get<any[]>(this.apiUrl + "/leagues");
  }

  getManagers(): Observable<any[]> {
    return this.http.get<any[]>(this.apiUrl + "/managers");
  }

  getPatches(): Observable<any[]> {
    return this.http.get<any[]>(this.apiUrl + "/patches");
  }
}
import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NgFor } from '@angular/common';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html'
})
export class AppComponent {
  protected readonly title = signal('auction-frontend');

  constructor(private auctionService: AuctionItemsService) {}

  ngOnInit() {
    this.auctionService.getPlayers().subscribe(data => {
      this.players = data;
      console.log(this.players)
    });
    this.auctionService.getBudget().subscribe(data => {
      this.budget = data;
    });
    this.auctionService.getLeagues().subscribe(data => {
      this.leagues = data;
    });
    this.auctionService.getManagers().subscribe(data => {
      this.managers = data;
    });
    this.auctionService.getPatches().subscribe(data => {
      this.patches = data;
    });
  }

  players: any[] = [];
  budget: any[] = [];
  leagues: any[] = [];
  managers: any[] = [];
  patches: any[] = [];
}
