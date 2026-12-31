import { Routes } from '@angular/router';
import { AuctionComponent } from './auction/auction.component';
import { Login } from './login/login.component';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./login/login.component').then(m => m.Login) },
  { path: 'auction', loadComponent: () => import('./auction/auction.component').then(m => m.AuctionComponent) },
  { path: 'roster', loadComponent: () => import('./roster/roster.component').then(m => m.RosterComponent) },
  { path: '', redirectTo: '/login', pathMatch: 'full' }
];

export default routes;