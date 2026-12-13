import { computed, Signal, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageService } from '@openng/optimus-ui/api';

import { getTranslocoModule } from '../../../core/testing/transloco-testing';
import {createQueryClientHarness} from '../../../core/testing/query-testing';
import { BookDialogHelperService } from '../../../features/book/service/book-dialog-helper.service';
import { LibraryService } from '../../../features/book/service/library.service';
import { ShelfService } from '../../../features/book/service/shelf.service';
import { MagicShelfService } from '../../../features/magic-shelf/service/magic-shelf.service';
import { UserService } from '../../../features/settings/user-management/user.service';
import { CommandPaletteService } from '../../../features/command-palette/command-palette.service';
import { AuthService } from '../../service/auth.service';
import { DialogLauncherService } from '../../services/dialog-launcher.service';
import { LayoutService } from '../layout.service';
import { AppThemeService } from '../../service/app-theme.service';
import type { AppearancePreference } from '../../model/app-state.model';

import { AppSidebarComponent } from './app.sidebar.component';

interface TestUser {
  name: string;
  username: string;
  permissions: Record<string, boolean>;
}

describe('AppSidebarComponent', () => {
  let fixture: ComponentFixture<AppSidebarComponent>;
  let component: AppSidebarComponent;
  let commandPaletteService: { open: ReturnType<typeof vi.fn> };
  let currentUser: WritableSignal<TestUser | null>;
  let setAppearancePreference: ReturnType<typeof vi.fn>;
  let appState: WritableSignal<{ appearancePreference: AppearancePreference }>;
  const sidebarCollapsed = signal(false);
  const isDesktop = signal(true);
  const currentPath = signal('/dashboard');
  const layoutService = {
    sidebarCollapsed,
    isDesktop,
    currentPath,
    desktopSidebarCollapsed: computed(() => isDesktop() && sidebarCollapsed()),
    shelfSort: signal({ field: 'name', order: 'asc' }),
    magicShelfSort: signal({ field: 'name', order: 'asc' }),
    closeMobileSidebar: vi.fn(),
    areSidebarCountsVisible: () => false,
  };

  beforeEach(() => {
    commandPaletteService = { open: vi.fn() };
    currentUser = signal<TestUser | null>(null);
    appState = signal({ appearancePreference: 'system' });
    setAppearancePreference = vi.fn((appearancePreference: AppearancePreference) => {
      appState.update(state => ({...state, appearancePreference}));
    });

    TestBed.configureTestingModule({
      imports: [AppSidebarComponent, getTranslocoModule()],
      providers: [
        ...createQueryClientHarness().providers,
        { provide: LibraryService, useValue: { libraries: signal([{ id: 1, name: 'Lecturas en papel' }]) } },
        { provide: ShelfService, useValue: { shelves: signal([]) } },
        {
          provide: DialogLauncherService,
          useValue: {
            openMagicShelfCreateDialog: vi.fn(() => Promise.resolve(null)),
          },
        },
        { provide: CommandPaletteService, useValue: commandPaletteService },
        { provide: BookDialogHelperService, useValue: { openShelfCreatorDialog: vi.fn(() => Promise.resolve(null)) } },
        { provide: AuthService, useValue: { logout: vi.fn(), isAuthenticated: () => false } },
        { provide: LayoutService, useValue: layoutService },
        { provide: UserService, useValue: { currentUser } },
        { provide: MagicShelfService, useValue: { shelves: signal([]) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: AppThemeService,
          useValue: {
            appState,
            appearancePreference: computed(() => appState().appearancePreference),
            setAppearancePreference,
          },
        },
      ],
    });

    TestBed.overrideComponent(AppSidebarComponent, { set: { template: '' } });

    fixture = TestBed.createComponent(AppSidebarComponent);
    component = fixture.componentInstance;
    layoutService.isDesktop.set(true);
    layoutService.currentPath.set('/dashboard');
    layoutService.closeMobileSidebar.mockReset();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('shows all books and shelves without a duplicate library section', () => {
    const sections = component.sections();
    expect(sections.map(section => section.menuKey)).not.toContain('library');
    expect(sections.find(section => section.menuKey === 'home')?.items.map(item => item.id)).toContain('allBooks');
    expect(sections.map(section => section.menuKey)).toContain('shelf');
  });

  it('opens the command palette from the sidebar search trigger', () => {
    component.openSearch();

    expect(commandPaletteService.open).toHaveBeenCalled();
  });

  it('closes the mobile drawer from the sidebar header close action', () => {
    component.closeMobileSidebar();

    expect(layoutService.closeMobileSidebar).toHaveBeenCalled();
  });

  it('derives user initials from a multi-part display name', () => {
    currentUser.set({ name: 'Alex Bilbie', username: 'alex', permissions: {} });

    expect(component.userInitials()).toBe('AB');
  });

  it('falls back to the first initial when the display name is a single part', () => {
    currentUser.set({ name: '  Cher ', username: 'cher', permissions: {} });

    expect(component.userInitials()).toBe('C');
  });

  it('uses the username when the display name is empty', () => {
    currentUser.set({ name: '', username: 'alex', permissions: {} });

    expect(component.userInitials()).toBe('A');
  });

  it('marks settings active from the current layout path', () => {
    const sidebar = component as unknown as { isSettingsActive: () => boolean };

    expect(sidebar.isSettingsActive()).toBe(false);

    layoutService.currentPath.set('/settings');

    expect(sidebar.isSettingsActive()).toBe(true);
  });

  it('returns an empty string when no user is signed in', () => {
    currentUser.set(null);

    expect(component.userInitials()).toBe('');
  });

  it('updates the appearance preference without closing the appearance menu', () => {
    const sidebar = component as unknown as {
      appearanceMenuOpen: Signal<boolean>;
      toggleAppearanceMenu(): void;
      updateAppearancePreference(appearancePreference: AppearancePreference): void;
    };

    sidebar.toggleAppearanceMenu();
    sidebar.updateAppearancePreference('dark');

    expect(setAppearancePreference).toHaveBeenCalledWith('dark');
    expect(appState().appearancePreference).toBe('dark');
    expect(sidebar.appearanceMenuOpen()).toBe(true);
  });

});
