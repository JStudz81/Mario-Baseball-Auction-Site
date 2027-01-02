import { Component } from '@angular/core';
import { TwitchPlayerComponent } from '../twitch-player/twitch-player.component';

@Component({
  selector: 'app-watch',
  standalone: true,
  imports: [TwitchPlayerComponent],
  templateUrl: './watch.component.html',
  styleUrl: './watch.component.css',
})
export class WatchComponent {}
