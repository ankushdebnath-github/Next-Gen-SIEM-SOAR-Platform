import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter }       from '@angular/router';
import { provideAnimations }   from '@angular/platform-browser/animations';
import { provideHttpClient }   from '@angular/common/http';
import { routes }              from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    // Several events in the same tick (e.g. a burst of socket messages or
    // mouse events) cause one refresh pass instead of one pass each.
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideAnimations(),
    provideHttpClient(),
  ],
};
