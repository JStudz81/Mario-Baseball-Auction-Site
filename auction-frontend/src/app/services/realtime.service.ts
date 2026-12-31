import { Injectable, signal } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private socket: Socket = io(environment.apiUrl);

  state = signal<any>({});
  private syncTick = signal(0);
  readonly revision = this.syncTick.asReadonly();

  constructor() {
    this.socket.on('state:sync', (newState) => {
      this.state.set(newState);
      this.syncTick.update((n) => n + 1);
    });
  }

  bump(): void {
    this.syncTick.update((n) => n + 1);
  }
}
