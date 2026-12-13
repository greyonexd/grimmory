import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {Router} from '@angular/router';
import {TranslocoPipe, TranslocoService} from '@jsverse/transloco';
import {ConfirmationService} from '@openng/optimus-ui/api';
import {
  LucideSquareArrowUpRightExit,
  type LucideIconData,
} from '@lucide/angular';
import {injectMutation, injectQuery} from '@tanstack/angular-query';

import {AppMenuComponent, type ContextMenuRequest} from '../../../../shared/ui/menu/app-menu.component';
import {AppMenuCheckboxComponent} from '../../../../shared/ui/menu/app-menu-checkbox.component';
import {AppMenuItemComponent} from '../../../../shared/ui/menu/app-menu-item.component';
import {AppMenuRadioGroupComponent} from '../../../../shared/ui/menu/app-menu-radio-group.component';
import {AppMenuRadioComponent} from '../../../../shared/ui/menu/app-menu-radio.component';
import {AppMenuSeparatorComponent} from '../../../../shared/ui/menu/app-menu-separator.component';
import {
  ShelfMembershipMenuComponent,
  type ShelfMembershipItem,
} from '../../../../shared/components/shelf-menu/shelf-membership-menu.component';
import {UserService} from '../../../settings/user-management/user.service';
import {MetadataSourceCommandService} from '../../../metadata/sources/metadata-source-command.service';
import {BookCommandService} from '../../data/book-command.service';
import {ShelfCommandService} from '../../../shelf/data/shelf-command.service';
import {
  injectPendingBookShelfMembership,
  overlayShelfIds,
} from '../../data/book-command-pending-state';
import {
  bookActionPermissions,
  bookCoverTargets,
} from '../../data/book-actions';
import {
  BOOK_READ_STATUS_LABEL_KEYS,
  BOOK_READ_STATUS_TARGETS,
  CLEAR_BOOK_READ_STATUS,
  type BookReadStatusTarget,
} from '../../data/book-values';
import {
  type BookDetail,
  type BookSummary,
  type BookReadStatus,
} from '../../data/book-response.models';
import {ShelfQueryService} from '../../../shelf/data/shelf-query.service';
import {legacyBookCachePatches, withLegacyBookCache} from '../../service/book-command-legacy-adapter';
import {BookDialogHelperService} from '../../service/book-dialog-helper.service';
@Component({
  selector: 'app-book-menu',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {class: 'contents'},
  imports: [
    TranslocoPipe,
    AppMenuComponent,
    AppMenuCheckboxComponent,
    AppMenuItemComponent,
    AppMenuRadioGroupComponent,
    AppMenuRadioComponent,
    AppMenuSeparatorComponent,
    ShelfMembershipMenuComponent,
  ],
  templateUrl: './book-menu.component.html',
})
export class BookMenuComponent {
  private readonly userService = inject(UserService);
  private readonly dialogHelper = inject(BookDialogHelperService);
  private readonly metadataSourceCommands = inject(MetadataSourceCommandService);
  private readonly bookCommands = inject(BookCommandService);
  private readonly shelfCommands = inject(ShelfCommandService);
  private readonly shelfQuery = inject(ShelfQueryService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  readonly books = input<readonly BookSummary[]>([]);
  readonly openInNewTab = input(false, {transform: booleanAttribute});

  readonly deleted = output<readonly number[]>();

  private readonly rootMenu = viewChild.required(AppMenuComponent);
  private readonly bookSnapshot = signal<BookSummary | null>(null);
  private readonly openMenuBookId = signal<number | null>(null);
  readonly openBookId = this.openMenuBookId.asReadonly();

  private readonly shelvesQuery = injectQuery(() => this.shelfQuery.shelves());
  private readonly pendingShelfMembership = injectPendingBookShelfMembership();

  private readonly shelfMembershipMutation = injectMutation(() => {
    const options = withLegacyBookCache(
      this.shelfCommands.updateMembership(), legacyBookCachePatches.shelfMembership);
    return {
      ...options,
      onSuccess: async (data, variables, onMutateResult, context) => {
        await options.onSuccess?.(data, variables, onMutateResult, context);
        this.updateShelfSnapshot(data);
      },
    } satisfies typeof options;
  });
  private readonly readStatusMutation = injectMutation(() => withLegacyBookCache(
    this.bookCommands.setReadStatus(), legacyBookCachePatches.readStatus));
  private readonly refreshMetadataMutation = injectMutation(() => this.metadataSourceCommands.refreshMetadata());
  private readonly deleteBooksMutation = injectMutation(() => {
    const options = withLegacyBookCache(
      this.bookCommands.deleteBooks(), legacyBookCachePatches.deleteBooks);
    return {
      ...options,
      onSuccess: async (data, variables, onMutateResult, context) => {
        await options.onSuccess?.(data, variables, onMutateResult, context);
        this.deleted.emit(data.removedBookIds);
      },
    } satisfies typeof options;
  });
  private readonly metadataLocksMutation = injectMutation(() => {
    const options = withLegacyBookCache(
      this.bookCommands.setAllMetadataLocks(), legacyBookCachePatches.metadataAllLocks);
    return {
      ...options,
      onError: async (error, variables, onMutateResult, context) => {
        await options.onError?.(error, variables, onMutateResult, context);
        this.metadataLocked.set(this.book()?.metadata?.allMetadataLocked ?? false);
      },
    } satisfies typeof options;
  });
  private readonly generateCoverMutation = injectMutation(() => this.bookCommands.generateCover());

  protected readonly readStatusTargets = BOOK_READ_STATUS_TARGETS;
  protected readonly clearReadStatus = CLEAR_BOOK_READ_STATUS;
  protected readonly clearReadStatusLabelKey = BOOK_READ_STATUS_LABEL_KEYS[CLEAR_BOOK_READ_STATUS];

  protected readonly book = computed<BookSummary | null>(() => {
    const snapshot = this.bookSnapshot();
    if (!snapshot) {
      return null;
    }
    return this.books().find(book => book.id === snapshot.id) ?? snapshot;
  });
  protected readonly actionPermissions = computed(() =>
    bookActionPermissions(this.userService.currentUser()?.permissions));
  protected readonly shelves = computed<ShelfMembershipItem[]>(() => {
    const book = this.book();
    if (!book) {
      return [];
    }
    const onShelfIds = overlayShelfIds(book, this.pendingShelfMembership().get(book.id));
    const currentUserId = this.userService.currentUser()?.id;
    return (this.shelvesQuery.data() ?? [])
      .filter(shelf => shelf.userId === currentUserId)
      .map(shelf => ({id: shelf.id, name: shelf.name, checked: onShelfIds.has(shelf.id)}));
  });
  protected readonly newTabIcon: LucideIconData = LucideSquareArrowUpRightExit.icon;
  protected readonly hasMetadataActions = computed(() => {
    const permissions = this.actionPermissions();
    return permissions.canEditMetadata || permissions.canLockUnlockMetadata;
  });
  protected readonly metadataLocked = linkedSignal(
    () => this.book()?.metadata?.allMetadataLocked ?? false,
  );
  protected readonly metadataLockPending = computed(() => this.metadataLocksMutation.isPending());

  openFor(book: BookSummary, request: ContextMenuRequest): void {
    if (!request.contextmenu && this.openMenuBookId() === book.id) {
      this.rootMenu().close();
      return;
    }
    this.bookSnapshot.set(book);
    this.openMenuBookId.set(book.id);
    this.rootMenu().openFrom(request);
  }

  close(): void {
    this.rootMenu().close();
  }

  protected statusLabelKey(status: BookReadStatusTarget): string {
    return BOOK_READ_STATUS_LABEL_KEYS[status];
  }

  protected clearOpenBook(): void {
    this.openMenuBookId.set(null);
  }

  protected onToggleShelf(shelfId: number, checked: boolean): void {
    this.shelfMembershipMutation.mutate({
      bookIds: [this.book()!.id],
      assignShelfIds: checked ? [shelfId] : [],
      unassignShelfIds: checked ? [] : [shelfId],
    });
  }

  protected onRemoveFromAllShelves(): void {
    const shelfIds = this.shelves().filter(shelf => shelf.checked).map(shelf => shelf.id);
    if (shelfIds.length === 0) {
      return;
    }
    this.shelfMembershipMutation.mutate({
      bookIds: [this.book()!.id],
      assignShelfIds: [],
      unassignShelfIds: shelfIds,
    });
  }

  protected onCreateShelf(): void {
    void this.dialogHelper.openShelfCreatorDialog();
  }

  protected onSetReadStatus(status: BookReadStatus): void {
    this.readStatusMutation.mutate({bookIds: [this.book()!.id], status});
  }

  protected onSearchMetadata(): void {
    this.router.navigate(['/book', this.book()!.id], {queryParams: {tab: 'match'}});
  }

  protected onFetchMetadata(): void {
    this.refreshMetadataMutation.mutate({refreshType: 'BOOKS', bookIds: [this.book()!.id]});
  }

  protected onFetchMetadataWithOptions(): void {
    void this.dialogHelper.openMetadataRefreshDialog(new Set([this.book()!.id]));
  }

  protected onEditMetadata(): void {
    this.router.navigate(['/book', this.book()!.id], {queryParams: {tab: 'edit'}});
  }

  protected onGenerateCover(): void {
    const book = this.book()!;
    for (const target of bookCoverTargets(book, 'generate')) {
      this.generateCoverMutation.mutate({bookId: book.id, target});
    }
  }

  protected onMetadataLockChange(locked: boolean): void {
    this.metadataLocksMutation.mutate({bookIds: [this.book()!.id], locked});
  }

  protected onDeleteRequested(): void {
    const book = this.book()!;
    this.confirmationService.confirm({
      message: this.transloco.translate('book.menu.confirm.deleteBookMessage', {title: book.metadata?.title}),
      header: this.transloco.translate('book.menu.confirm.deleteBookHeader'),
      icon: 'pi pi-exclamation-triangle',
      acceptIcon: 'pi pi-trash',
      rejectIcon: 'pi pi-times',
      acceptLabel: this.transloco.translate('common.delete'),
      rejectLabel: this.transloco.translate('common.cancel'),
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonStyleClass: 'p-button-outlined',
      accept: () => this.deleteBooksMutation.mutate({bookIds: [book.id]}),
    });
  }

  private updateShelfSnapshot(books: readonly BookDetail[]): void {
    const snapshot = this.bookSnapshot();
    const updated = books.find(book => book.id === snapshot?.id);
    if (snapshot && updated) {
      this.bookSnapshot.set({...snapshot, shelves: updated.shelves});
    }
  }
}
