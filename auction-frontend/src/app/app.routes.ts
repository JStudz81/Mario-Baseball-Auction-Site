import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./login/login.component').then(m => m.Login) },
  { path: 'home', loadComponent: () => import('./home/home.component').then(m => m.HomeComponent) },
  { path: 'auction', loadComponent: () => import('./auction/auction.component').then(m => m.AuctionComponent) },
  { path: 'tv', loadComponent: () => import('./tv/tv.component').then(m => m.TvComponent) },
  { path: 'watch', loadComponent: () => import('./watch/watch.component').then(m => m.WatchComponent) },
  { path: 'roster', loadComponent: () => import('./roster/roster.component').then(m => m.RosterComponent) },
  { path: 'teams', loadComponent: () => import('./teams/teams.component').then(m => m.TeamsComponent) },
  { path: 'teams/:managerId', loadComponent: () => import('./roster/roster.component').then(m => m.RosterComponent) },
  { path: 'schedule', loadComponent: () => import('./schedule/schedule.component').then(m => m.ScheduleComponent) },
  { path: 'schedule/:gameId', loadComponent: () => import('./box-score/box-score.component').then(m => m.BoxScoreComponent) },
  { path: 'stats', loadComponent: () => import('./stats/stats.component').then(m => m.StatsComponent) },
  { path: 'stats/:playerId', loadComponent: () => import('./stats/player-stats.component').then(m => m.PlayerStatsComponent) },
  { path: 'playoffs', loadComponent: () => import('./playoffs/playoffs.component').then(m => m.PlayoffsComponent) },
  { path: 'results', loadComponent: () => import('./results/results.component').then(m => m.ResultsComponent) },
  { path: '', redirectTo: '/home', pathMatch: 'full' }
];

export default routes;
