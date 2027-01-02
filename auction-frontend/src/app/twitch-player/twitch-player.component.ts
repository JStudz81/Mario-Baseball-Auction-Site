import { Component, HostListener, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { environment } from '../../environments/environment';

const CHANNEL_PATTERN = /^[A-Za-z0-9_]{3,25}$/;

export function twitchChannelName(value: string | undefined): string {
  const channel = (value || '').trim();
  return CHANNEL_PATTERN.test(channel) ? channel : '';
}

export function twitchEmbedParent(hostname: string): string | null {
  const host = hostname.trim().toLowerCase();
  if (!host) {
    return null;
  }
  if (host === 'localhost' || host === '127.0.0.1') {
    return host;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return null;
  }
  return host;
}

@Component({
  selector: 'app-twitch-player',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './twitch-player.component.html',
  styleUrl: './twitch-player.component.css',
})
export class TwitchPlayerComponent {
  @Input() showChat = false;

  readonly channel = twitchChannelName(environment.twitchChannel);
  readonly channelUrl = this.channel ? `https://www.twitch.tv/${this.channel}` : 'https://www.twitch.tv/';
  readonly embedParent = twitchEmbedParent(typeof location === 'undefined' ? '' : location.hostname);
  readonly playerUrl: SafeResourceUrl | null;
  readonly chatUrl: SafeResourceUrl | null;
  readonly narrow = signal(this.isNarrowViewport());

  constructor(private sanitizer: DomSanitizer) {
    this.playerUrl = this.embedSrc(
      this.channel && this.embedParent
        ? `https://player.twitch.tv/?channel=${encodeURIComponent(this.channel)}&parent=${encodeURIComponent(this.embedParent)}&autoplay=false&muted=false`
        : ''
    );
    this.chatUrl = this.embedSrc(
      this.channel && this.embedParent
        ? `https://www.twitch.tv/embed/${encodeURIComponent(this.channel)}/chat?parent=${encodeURIComponent(this.embedParent)}&darkpopout`
        : ''
    );
  }

  @HostListener('window:resize')
  onResize(): void {
    this.narrow.set(this.isNarrowViewport());
  }

  showEmbed(): boolean {
    return !!this.playerUrl && !this.narrow();
  }

  private isNarrowViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth < 720;
  }

  private embedSrc(url: string): SafeResourceUrl | null {
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  }
}
