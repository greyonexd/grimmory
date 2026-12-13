import {ChangeDetectionStrategy, Component, computed, effect, inject} from '@angular/core';
import {translateSignal} from '@jsverse/transloco';

import {AppPageHeaderComponent} from '../../shared/layout/page-header/app.page-header.component';
import {PageTitleService} from '../../shared/service/page-title.service';
import {DisplayPreferencesComponent} from '../settings/view-preferences-parent/display-preferences/display-preferences.component';
import {SidebarSortingPreferencesComponent} from '../settings/view-preferences-parent/sidebar-sorting-preferences/sidebar-sorting-preferences.component';

@Component({
  selector: 'app-catalog-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppPageHeaderComponent, DisplayPreferencesComponent, SidebarSortingPreferencesComponent],
  template: `
    <div class="app-page">
      <app-page-header [pageHeader]="header()" />
      <div class="grid max-w-3xl gap-6">
        <app-display-preferences />
        <app-sidebar-sorting-preferences />
      </div>
    </div>
  `,
})
export class CatalogSettingsComponent {
  private readonly title = translateSignal('layout.menu.settings');
  private readonly pageTitle = inject(PageTitleService);
  protected readonly header = computed(() => ({title: this.title()}));

  constructor() {
    effect(() => this.pageTitle.setPageTitle(this.title()));
  }
}
