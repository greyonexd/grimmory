import { NavItem, NavItemType } from './nav-item.model';

export interface ShellNavPermissions {
  admin?: boolean;
  canManageLibrary?: boolean;
  canEditMetadata?: boolean;
  canUpload?: boolean;
  canAccessLibraryStats?: boolean;
  canAccessUserStats?: boolean;
  canAccessBookdrop?: boolean;
}

export interface ShellActionHandlers {
  addByIsbn: () => void;
  createShelf: () => void;
  createMagicShelf: () => void;
}

type TranslateFn = (key: string) => string;

interface PageDefinition {
  id: string;
  labelKey: string;
  icon: string;
  routerLink: string[];
  type?: NavItemType;
  isVisible?: (permissions: ShellNavPermissions) => boolean;
}

interface ActionDefinition {
  id: string;
  labelKey: string;
  icon: string;
  run: (handlers: ShellActionHandlers) => () => void;
  isVisible?: (permissions: ShellNavPermissions) => boolean;
}

function canManageLibraries(permissions: ShellNavPermissions): boolean {
  return !!permissions.admin || !!permissions.canManageLibrary;
}

const HOME_PAGE_DEFINITIONS: readonly PageDefinition[] = [
  {
    id: 'dashboard',
    labelKey: 'catalog.title',
    icon: 'book-open',
    routerLink: ['/dashboard'],
  },
  {
    id: 'allBooks',
    labelKey: 'layout.menu.allBooks',
    icon: 'library-big',
    routerLink: ['/all-books'],
    type: 'allBooks',
  },
  {
    id: 'series',
    labelKey: 'layout.menu.series',
    icon: 'book-copy',
    routerLink: ['/series'],
    type: 'series',
  },
  {
    id: 'authors',
    labelKey: 'layout.menu.authors',
    icon: 'users',
    routerLink: ['/authors'],
    type: 'authors',
  },
] as const;

const SECONDARY_PAGE_DEFINITIONS: readonly PageDefinition[] = [
  {
    id: 'settings',
    labelKey: 'layout.menu.settings',
    icon: 'settings',
    routerLink: ['/settings'],
  },
] as const;

const ACTION_DEFINITIONS: readonly ActionDefinition[] = [
  {
    id: 'addByIsbn',
    labelKey: 'catalog.add',
    icon: 'plus',
    run: (handlers) => handlers.addByIsbn,
    isVisible: canManageLibraries,
  },
  {
    id: 'createShelf',
    labelKey: 'book.shelfCreator.title',
    icon: 'bookmark',
    run: (handlers) => handlers.createShelf,
  },
  {
    id: 'createMagicShelf',
    labelKey: 'layout.menu.createMagicShelf',
    icon: 'sparkles',
    run: (handlers) => handlers.createMagicShelf,
  },
] as const;

function isVisible<T extends { isVisible?: (permissions: ShellNavPermissions) => boolean }>(
  definition: T,
  permissions: ShellNavPermissions,
): boolean {
  return definition.isVisible ? definition.isVisible(permissions) : true;
}

function toPageNavItem(definition: PageDefinition, translate: TranslateFn): NavItem {
  return {
    id: definition.id,
    label: translate(definition.labelKey),
    icon: definition.icon,
    routerLink: definition.routerLink,
    type: definition.type,
  };
}

export function buildHomeNavItems(translate: TranslateFn): NavItem[] {
  return HOME_PAGE_DEFINITIONS.map((definition) => toPageNavItem(definition, translate));
}

export function buildAllNavPages(
  translate: TranslateFn,
  permissions: ShellNavPermissions,
): NavItem[] {
  return [...HOME_PAGE_DEFINITIONS, ...SECONDARY_PAGE_DEFINITIONS]
    .filter((definition) => isVisible(definition, permissions))
    .map((definition) => toPageNavItem(definition, translate));
}

export function buildQuickActionNavItems(
  translate: TranslateFn,
  permissions: ShellNavPermissions,
  handlers: ShellActionHandlers,
): NavItem[] {
  return ACTION_DEFINITIONS
    .filter((definition) => isVisible(definition, permissions))
    .map((definition) => ({
      id: definition.id,
      label: translate(definition.labelKey),
      icon: definition.icon,
      action: definition.run(handlers),
    }));
}

const ALL_PAGE_DEFINITIONS: readonly PageDefinition[] = [
  ...HOME_PAGE_DEFINITIONS,
  ...SECONDARY_PAGE_DEFINITIONS,
] as const;

export function findPageNavItem(
  id: string,
  translate: TranslateFn,
  permissions: ShellNavPermissions,
): NavItem | null {
  const definition = ALL_PAGE_DEFINITIONS.find((page) => page.id === id);
  if (!definition || !isVisible(definition, permissions)) {
    return null;
  }
  return toPageNavItem(definition, translate);
}
