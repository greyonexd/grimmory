import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter, Router} from '@angular/router';
import {ConfirmationService} from '@openng/optimus-ui/api';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {signal, type WritableSignal} from '@angular/core';

import {createQueryClientHarness} from '../../../../core/testing/query-testing';
import {getTranslocoModule} from '../../../../core/testing/transloco-testing';
import {UserService} from '../../../settings/user-management/user.service';
import {BookCommandService} from '../../data/book-command.service';
import {ShelfCommandService} from '../../../shelf/data/shelf-command.service';
import {ShelfQueryService} from '../../../shelf/data/shelf-query.service';
import {BookSummary} from '../../data/book-response.models';
import {BookDialogHelperService} from '../../service/book-dialog-helper.service';
import {AppSettingsService} from '../../../../shared/service/app-settings.service';
import {FileDownloadService} from '../../../../shared/service/file-download.service';
import {BookNavigationService} from '../../service/book-navigation.service';
import {BookMenuComponent} from './book-menu.component';

type Permissions = Record<string, boolean>;

const NO_PERMISSIONS: Permissions = {};
const ALL_PERMISSIONS: Permissions = {
  canDownload: true,
  canEmailBook: true,
  canEditMetadata: true,
  canBulkLockUnlockMetadata: true,
  canDeleteBook: true,
  canMoveOrganizeFiles: true,
};

function makeBook(overrides: Partial<BookSummary> = {}): BookSummary {
  return {
    id: 1,
    libraryId: 1,
    libraryName: 'Library',
    metadata: {bookId: 1, title: 'The Warden', allMetadataLocked: false},
    primaryFile: {id: 10, bookId: 1, book: true, folderBased: false, bookType: 'EPUB'},
    ...overrides,
  };
}

describe('BookMenuComponent row gating', () => {
  let fixture: ComponentFixture<BookMenuComponent>;
  let element: HTMLElement;
  let permissions: WritableSignal<Permissions>;
  let diskType: WritableSignal<string>;

  beforeEach(() => {
    permissions = signal(NO_PERMISSIONS);
    diskType = signal('LOCAL');
    const harness = createQueryClientHarness();

    TestBed.configureTestingModule({
      imports: [BookMenuComponent, getTranslocoModule()],
      providers: [
        ...harness.providers,
        provideRouter([{path: '**', children: []}]),
        {provide: UserService, useValue: {currentUser: () => ({id: 1, permissions: permissions()})}},
        {provide: ShelfQueryService, useValue: {shelves: () => ({queryKey: ['shelves'], queryFn: () => []})}},
        {provide: BookCommandService, useValue: {
          setReadStatus: () => ({mutationFn: () => Promise.resolve([])}),
          deleteBooks: () => ({mutationFn: () => Promise.resolve({removedBookIds: []})}),
          deleteAdditionalFile: () => ({mutationFn: () => Promise.resolve({bookId: 1, fileId: 10})}),
          resetProgress: () => ({mutationFn: () => Promise.resolve([])}),
          quickSend: () => ({mutationFn: () => Promise.resolve()}),
        }},
        {provide: ShelfCommandService, useValue: {
          updateMembership: () => ({
            mutationKey: ['test', 'shelf-membership'],
            mutationFn: () => Promise.resolve([{id: 1, shelves: []}]),
          }),
        }},
        {provide: BookDialogHelperService, useValue: {}},
        {provide: AppSettingsService, useValue: {appSettings: () => ({diskType: diskType()})}},
        {provide: FileDownloadService, useValue: {downloadFile: () => undefined}},
        {provide: BookNavigationService, useValue: {readBook: () => undefined}},
        {provide: ConfirmationService, useValue: {confirm: () => undefined}},
      ],
    });

    fixture = TestBed.createComponent(BookMenuComponent);
    element = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('openInNewTab', true);
    showBook(makeBook());
  });

  function showBook(book: BookSummary | null): void {
    (fixture.componentInstance as unknown as {bookSnapshot: {set(value: BookSummary | null): void}})
      .bookSnapshot.set(book);
  }

  function rowLabels(): string[] {
    fixture.detectChanges();
    const root = element.querySelector('app-menu') as HTMLElement;
    return Array.from(root.querySelectorAll(':scope > app-menu-item, :scope > div > app-menu-item')).map(
      el => el.textContent?.trim() ?? '',
    );
  }

  it('gates each row on permissions', () => {
    expect(rowLabels()).toEqual(['Open Details in New Tab', 'Add to Shelf', 'Mark as']);

    permissions.set(ALL_PERMISSIONS);
    expect(rowLabels()).toEqual([
      'Open Details in New Tab',
      'Add to Shelf',
      'Mark as',
      'Edit Metadata',
      'Delete',
    ]);

    permissions.set({...ALL_PERMISSIONS, canMoveOrganizeFiles: false});
    fixture.componentRef.setInput('openInNewTab', false);
    expect(rowLabels()).toEqual(['Add to Shelf', 'Mark as', 'Edit Metadata', 'Delete']);
  });

  it('opens the ISBN editor directly for the current book', () => {
    permissions.set({canEditMetadata: true});
    expect(rowLabels()).toContain('Edit Metadata');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.componentInstance['onEditMetadata']();
    expect(navigate).toHaveBeenCalledWith(['/book', 1], {queryParams: {tab: 'edit'}});
  });

  it('shows the same catalogue actions for physical books and alternative formats', () => {
    permissions.set(ALL_PERMISSIONS);

    showBook(makeBook({primaryFile: undefined}));
    expect(rowLabels()).toEqual(['Open Details in New Tab', 'Add to Shelf', 'Mark as', 'Edit Metadata', 'Delete']);

    showBook(makeBook({
      primaryFile: undefined,
      alternativeFormats: [{id: 11, bookId: 1, book: true, folderBased: false, bookType: 'AUDIOBOOK'}],
    }));
    expect(rowLabels()).toEqual([
      'Open Details in New Tab',
      'Add to Shelf',
      'Mark as',
      'Edit Metadata',
      'Delete',
    ]);

    showBook(null);
    expect(rowLabels()).toEqual(['Add to Shelf', 'Mark as', 'Edit Metadata', 'Delete']);
  });

  it('keeps confirmed shelf state when the book leaves the current result page', async () => {
    showBook(makeBook({
      shelves: [{id: 7, name: 'Reading List', userId: 1, publicShelf: false}],
    }));
    fixture.componentRef.setInput('books', []);

    (fixture.componentInstance as unknown as {
      onToggleShelf(shelfId: number, checked: boolean): void;
    }).onToggleShelf(7, false);

    await vi.waitFor(() => {
      const book = (fixture.componentInstance as unknown as {book(): BookSummary | null}).book();
      expect(book?.shelves).toEqual([]);
    });
  });
});
