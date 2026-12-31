import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./login/login.component').then(m => m.Login) },
  { path: 'home', loadComponent: () => import('./home/home.component').then(m => m.HomeComponent) },
  { path: 'auction', loadComponent: () => import('./auction/auction.component').then(m => m.AuctionComponent) },
  { path: 'roster', loadComponent: () => import('./roster/roster.component').then(m => m.RosterComponent) },
  { path: 'teams', loadComponent: () => import('./teams/teams.component').then(m => m.TeamsComponent) },
  { path: 'teams/:managerId', loadComponent: () => import('./roster/roster.component').then(m => m.RosterComponent) },
  { path: 'schedule', loadComponent: () => import('./schedule/schedule.component').then(m => m.ScheduleComponent) },
  { path: 'playoffs', loadComponent: () => import('./playoffs/playoffs.component').then(m => m.PlayoffsComponent) },
  { path: 'results', loadComponent: () => import('./results/results.component').then(m => m.ResultsComponent) },
  { path: '', redirectTo: '/home', pathMatch: 'full' }
];

export default routes;
