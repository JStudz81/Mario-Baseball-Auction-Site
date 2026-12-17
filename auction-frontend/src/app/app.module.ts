import { LOCALE_ID } from '@angular/core';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { AuthInterceptor } from './interceptors/auth.interceptor';

export function appConfig() {
  return {
    providers: [
      { provide: LOCALE_ID, useValue: 'en-US' },
      provideHttpClient(withInterceptorsFromDi()),
      AuthInterceptor
    ]
  };
}

