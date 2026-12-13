import { Component, computed, inject, signal } from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {injectQuery} from '@tanstack/angular-query';
import {lastValueFrom} from 'rxjs';
import {map} from 'rxjs/operators';
import {API_CONFIG} from '../../../core/config/api-config';
import {QUERY_DEFAULTS} from '../../../core/data/query-transport';
import {bookQueryKeys} from '../../../features/book/data/book-query-keys';
import {BookQueryService} from '../../../features/book/data/book-query.service';
import type {BrowseCollectionFilterParams} from '../../../core/data/browse-query-params';
import type {BookQueryFacetKey} from '../../../features/book/data/book-query-params';
import type {BookBrowseScope} from '../../../features/book/browse/book-browse-scope';
import {browseFacetEntries} from '../../browse/facets';
import { RouterLink } from '@angular/router';
import { AppSidebarSectionComponent } from './app.sidebar-section.component';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { BookDialogHelperService } from '../../../features/book/service/book-dialog-helper.service';
import {
  LucideCheck,
  LucideChevronDown,
  LucideDynamicIcon,
  LucideLogOut,
  LucidePalette,
  LucidePanelLeftClose,
  LucidePanelLeftOpen,
  LucidePlus,
  LucideSearch,
  LucideSettings,
  LucideUserPen,
  LucideX,
} from '@lucide/angular';
import { LibraryService } from '../../../features/book/service/library.service';
import { LibraryHealthService } from '../../../features/book/service/library-health.service';
import { ShelfService } from '../../../features/book/service/shelf.service';
import { UserService } from '../../../features/settings/user-management/user.service';
import { MagicShelfService } from '../../../features/magic-shelf/service/magic-shelf.service';
import { DialogLauncherService } from '../../services/dialog-launcher.service';
import { CommandPaletteService } from '../../../features/command-palette/command-palette.service';
import { AuthService } from '../../service/auth.service';
import { LayoutService } from '../layout.service';
import { TranslocoDirective, TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { toSignal } from '@angular/core/rxjs-interop';
import { SidebarSection } from '../navigation/nav-item.model';
import {
  buildHomeSection,
  buildLibrarySection,
  buildMagicShelfSection,
  buildShelfSection,
} from './sidebar-sections';
import { AppThemeService } from '../../service/app-theme.service';
import type { AppearancePreference } from '../../model/app-state.model';
import { APPEARANCE_OPTIONS } from '../theme/appearance-options';
import {AppMenuComponent} from '../../ui/menu/app-menu.component';
import {AppMenuItemComponent} from '../../ui/menu/app-menu-item.component';
import {AppMenuTriggerDirective} from '../../ui/menu/app-menu-trigger.directive';

// Keyed under book collections so every book change refreshes these counts.
const SERIES_COUNT_QUERY_KEY = [...bookQueryKeys.collections(), 'series-count'] as const;
const AUTHOR_COUNT_QUERY_KEY = [...bookQueryKeys.collections(), 'author-count'] as const;
const UNFILTERED_BOOKS: BrowseCollectionFilterParams<BookQueryFacetKey> = {facets: {}};
type SidebarCountFacet = 'library' | 'shelf' | 'shelf_status';
const isSidebarCountFacet = (key: string): key is SidebarCountFacet =>
  key === 'library' || key === 'shelf' || key === 'shelf_status';
const ABOVE_ALIGN_LEFT: ConnectedPosition[] = [
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
];
function computeInitials(name: string | null | undefined, username: string | null | undefined): string {
  const source = (name?.trim() || username?.trim() || '').trim();
  if (!source) return '';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0][0].toUpperCase();
}

function detectSearchShortcut(userAgent: string): string {
  return /Mac|iPhone|iPad|iPod/i.test(userAgent) ? '⌘K' : 'Ctrl+K';
}

@Component({
  selector: 'app-sidebar',
  imports: [
    AppSidebarSectionComponent,
    LucideCheck,
    LucideChevronDown,
    LucideDynamicIcon,
    LucideLogOut,
    LucidePalette,
    LucidePanelLeftClose,
    LucidePanelLeftOpen,
    LucidePlus,
    LucideSearch,
    LucideSettings,
    LucideUserPen,
    LucideX,
    AppMenuComponent,
    AppMenuItemComponent,
    AppMenuTriggerDirective,
    RouterLink,
    TranslocoDirective,
    TranslocoPipe,
    Tooltip,
    CdkTrapFocus,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
  ],
  templateUrl: './app.sidebar.component.html',
  styleUrl: './app.sidebar.component.scss',
})
export class AppSidebarComponent {
  private readonly libraryService = inject(LibraryService);
  private readonly libraryHealthService = inject(LibraryHealthService);
  private readonly shelfService = inject(ShelfService);
  protected readonly dialogLauncherService = inject(DialogLauncherService);
  private readonly commandPaletteService = inject(CommandPaletteService);
  protected readonly bookDialogHelperService = inject(BookDialogHelperService);
  private readonly authService = inject(AuthService);
  readonly layoutService = inject(LayoutService);
  private readonly userService = inject(UserService);
  private readonly magicShelfService = inject(MagicShelfService);
  private readonly http = inject(HttpClient);
  private readonly bookQuery = inject(BookQueryService);
  private readonly t = inject(TranslocoService);
  private readonly themeService = inject(AppThemeService);

  readonly currentUser = this.userService.currentUser;
  protected readonly activeLang = toSignal(this.t.langChanges$, { initialValue: this.t.getActiveLang() });
  private readonly translate = (key: string): string => this.t.translate(key);
  protected readonly userPopoverOpen = signal(false);
  protected readonly userPopoverOrigin = signal<CdkOverlayOrigin | null>(null);
  protected readonly appearanceMenuOpen = signal(false);
  protected readonly appearanceOptions = APPEARANCE_OPTIONS;
  protected readonly selectedAppearancePreference = this.themeService.appearancePreference;
  protected readonly selectedAppearanceLabel = computed(() => {
    this.activeLang();
    const selectedOption = APPEARANCE_OPTIONS.find(option => option.value === this.selectedAppearancePreference());
    return selectedOption ? this.translate(selectedOption.labelKey) : '';
  });
  protected readonly isSettingsActive = computed(() => this.layoutService.currentPath() === '/settings');

  readonly searchShortcutLabel = detectSearchShortcut(
    typeof navigator !== 'undefined' ? navigator.userAgent : ''
  );

  private readonly homeCountsEnabled = computed(() =>
    this.authService.isAuthenticated() && this.layoutService.areSidebarCountsVisible('home'));
  // Temporary: Using the /app/ endpoints until the new ones are ready. They work for now, easy enough to swap when ready.
  private readonly seriesCountQuery = injectQuery(() => ({
    queryKey: SERIES_COUNT_QUERY_KEY,
    queryFn: () => this.entityCount('series'),
    enabled: this.homeCountsEnabled(),
    ...QUERY_DEFAULTS,
  }));
  private readonly authorCountQuery = injectQuery(() => ({
    queryKey: AUTHOR_COUNT_QUERY_KEY,
    queryFn: () => this.entityCount('authors'),
    enabled: this.homeCountsEnabled(),
    ...QUERY_DEFAULTS,
  }));

  private readonly facetCounts = {
    library: this.facetCountsQuery('library', ['library']),
    shelf: this.facetCountsQuery('shelf', ['shelf', 'magicShelf']),
    shelf_status: this.facetCountsQuery('shelf_status', ['home', 'shelf']),
  };

  private facetCountsQuery(facet: SidebarCountFacet, sections: readonly string[]) {
    return injectQuery(() => ({
      ...this.bookQuery.facet(facet, UNFILTERED_BOOKS),
      enabled: this.authService.isAuthenticated()
        && sections.some(section => this.layoutService.areSidebarCountsVisible(section)),
    }));
  }

  private bookCount(scope: BookBrowseScope | null): number | undefined {
    if (scope === null) {
      return this.facetTotal('shelf_status');
    }
    const countFacet = browseFacetEntries(scope.facets, isSidebarCountFacet).at(0);
    return countFacet === undefined ? undefined : this.facetTotal(countFacet[0], countFacet[1].include);
  }

  private facetTotal(facet: SidebarCountFacet, values?: readonly string[]): number | undefined {
    return this.facetCounts[facet].data()?.values
      .filter(value => values === undefined || values.includes(value.value))
      .reduce((total, value) => total + value.count, 0);
  }

  private entityCount(entity: 'series' | 'authors'): Promise<number> {
    return lastValueFrom(this.http
      .get<{totalElements: number}>(`${API_CONFIG.BASE_URL}/api/v1/app/${entity}`, {params: {page: 0, size: 1}})
      .pipe(map(response => response.totalElements)));
  }

  readonly sections = computed<SidebarSection[]>(() => {
    this.activeLang();
    return [
      ...buildHomeSection(this.translate, {
        series: this.seriesCountQuery.data() ?? 0,
        authors: this.authorCountQuery.data() ?? 0,
      }),
      ...buildLibrarySection(
        this.libraryService.libraries(),
        this.layoutService.librarySort(),
        this.translate,
        { health: this.libraryHealthService },
      ),
      ...buildShelfSection(
        this.shelfService.shelves(),
        this.layoutService.shelfSort(),
        this.translate,
      ),
      ...buildMagicShelfSection(
        this.magicShelfService.shelves(),
        this.layoutService.magicShelfSort(),
        this.translate,
      ),
    ].map(section => ({
      ...section,
      items: section.items.map(item =>
        item.bookScope === undefined ? item : {...item, bookCount: this.bookCount(item.bookScope)}),
    }));
  });

  readonly userInitials = computed(() => {
    const user = this.currentUser();
    return user ? computeInitials(user.name, user.username) : '';
  });

  protected readonly aboveMenuPositions = ABOVE_ALIGN_LEFT;

  openSearch(): void {
    this.commandPaletteService.open();
  }

  closeMobileSidebar(): void {
    this.layoutService.closeMobileSidebar();
  }

  protected toggleUserPopover(origin: CdkOverlayOrigin): void {
    if (this.userPopoverOpen() && this.userPopoverOrigin() === origin) {
      this.closeUserPopover();
      return;
    }

    this.userPopoverOrigin.set(origin);
    this.userPopoverOpen.set(true);
  }

  protected closeUserPopover(): void {
    this.userPopoverOpen.set(false);
    this.appearanceMenuOpen.set(false);
  }

  protected toggleAppearanceMenu(): void {
    this.appearanceMenuOpen.update(open => !open);
  }

  protected updateAppearancePreference(appearancePreference: AppearancePreference): void {
    this.themeService.setAppearancePreference(appearancePreference);
  }

  protected openAccountSettings(): void {
    void this.dialogLauncherService.openUserProfileDialog().catch(() => undefined);
    this.closeUserPopover();
  }

  protected logout(): void {
    this.authService.logout();
    this.closeUserPopover();
  }

  protected onUserPopoverKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeUserPopover();
    }
  }

}
