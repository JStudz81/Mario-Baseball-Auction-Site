import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class HttpService {
  private baseUrl = '/api';

  constructor(private http: HttpClient) {}

  post<T>(url: string, data?: object): Observable<T> {
    return this.http.post<T>(this.baseUrl + url, data);
  }

  get<T>(url: string): Observable<T> {
    return this.http.get<T>(this.baseUrl + url);
  }

  put<T>(url: string, data?: object): Observable<T> {
    return this.http.put<T>(this.baseUrl + url, data);
  }
}
