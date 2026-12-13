import {DOCUMENT} from '@angular/common';
import {Service, inject} from '@angular/core';
import {TranslocoService} from '@jsverse/transloco';
import {Optimus} from '@openng/optimus-ui/config';
import {firstValueFrom} from 'rxjs';
import {SPANISH_WIDGETS} from '../../core/config/optimus-es';
import {AVAILABLE_LANGS} from '../../core/config/transloco-loader';

const DEFAULT_LOCALE = 'en';
const STORAGE_KEY = 'appLocale';

@Service()
export class AppLocaleService {
  private readonly translocoService = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly widgets = inject(Optimus);
  private readonly defaultWidgetLanguage = this.widgets.translation;

  getDisplayLocale(): string {
    const locale = localStorage.getItem(STORAGE_KEY);
    return locale && AVAILABLE_LANGS.includes(locale) ? locale : DEFAULT_LOCALE;
  }

  async applyLocale(locale: string): Promise<void> {
    const nextLocale = AVAILABLE_LANGS.includes(locale) ? locale : DEFAULT_LOCALE;
    await firstValueFrom(this.translocoService.load(nextLocale));
    this.translocoService.setActiveLang(nextLocale);
    this.document.documentElement.lang = nextLocale;
    this.widgets.setTranslation(nextLocale === 'es' ? SPANISH_WIDGETS : this.defaultWidgetLanguage);
    localStorage.setItem(STORAGE_KEY, nextLocale);
  }
}
