import {Component, computed, inject, linkedSignal, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {TranslocoDirective, TranslocoService} from '@jsverse/transloco';
import {MessageService} from '@openng/optimus-ui/api';
import {injectMutation} from '@tanstack/angular-query';
import {DynamicDialogRef} from '@openng/optimus-ui/dynamicdialog';
import {InputText} from '@openng/optimus-ui/inputtext';
import {firstValueFrom} from 'rxjs';
import {AppButtonComponent} from '../../shared/ui/button/app-button.component';
import {BookCommandService} from '../book/data/book-command.service';
import {BookService} from '../book/service/book.service';
import {BookMetadataManageService} from '../book/service/book-metadata-manage.service';
import {LibraryService} from '../book/service/library.service';
import {CatalogShelvesService, WISHLIST_SHELF} from './catalog-shelves.service';

@Component({
  selector: 'app-wishlist-dialog',
  imports: [FormsModule, TranslocoDirective, InputText, AppButtonComponent],
  template: `
    <form *transloco="let t" class="grid gap-4 p-5 sm:p-6" (ngSubmit)="save()">
      <h2 class="m-0 text-xl font-semibold">{{ t('edition.wish') }}</h2>
      <p class="m-0 text-sm text-text-secondary">{{ t('edition.wishHint') }}</p>
      @if (libraries().length > 1) {
        <label class="grid gap-1">{{ t('book.fields.library') }}
          <select name="library" class="rounded-md border border-border bg-card p-2" [(ngModel)]="libraryId" [disabled]="locked()">
            @for (library of libraries(); track library.id) { <option [ngValue]="library.id">{{ library.name }}</option> }
          </select>
        </label>
      }
      <label class="grid gap-1">{{ t('book.fields.title') }}
        <input pInputText name="title" required [(ngModel)]="title" [disabled]="locked()" />
      </label>
      <label class="grid gap-1">{{ t('edition.author') }}
        <input pInputText name="author" required [(ngModel)]="author" [disabled]="locked()" />
      </label>
      @if (error(); as key) { <p role="alert" class="m-0 text-sm">{{ t(key) }}</p> }
      <div class="flex flex-wrap justify-end gap-2">
        <app-button [disabled]="saving()" [label]="t('common.close')" (clicked)="ref.close()" />
        <app-button type="submit" tone="primary" variant="solid" [loading]="saving()"
          [disabled]="!title.trim() || !author.trim() || !libraryId()" [label]="t(createdId() ? 'common.retry' : 'common.save')" />
      </div>
    </form>
  `,
})
export class WishlistDialogComponent {
  protected readonly ref = inject(DynamicDialogRef);
  private readonly books = inject(BookService);
  private readonly commands = inject(BookCommandService);
  private readonly createBook = injectMutation(() => this.commands.createPhysicalBook());
  private readonly messages = inject(MessageService);
  private readonly translations = inject(TranslocoService);
  private readonly metadata = inject(BookMetadataManageService);
  private readonly shelves = inject(CatalogShelvesService);
  protected readonly libraries = inject(LibraryService).libraries;
  protected readonly libraryId = linkedSignal(() => this.libraries()[0]?.id ?? null);
  protected title = '';
  protected author = '';
  protected readonly saving = signal(false);
  protected readonly createdId = signal<number | null>(null);
  protected readonly locked = computed(() => this.saving() || this.createdId() != null);
  protected readonly error = signal('');
  private shelved = false;

  async save(): Promise<void> {
    const libraryId = this.libraryId();
    if (!libraryId || !this.title.trim() || !this.author.trim() || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const shelf = await this.shelves.ensureOwnedShelf(WISHLIST_SHELF);
      let id = this.createdId();
      if (id == null) {
        const book = await this.createBook.mutateAsync({
          libraryId, title: this.title.trim(), authors: [this.author.trim()],
        });
        id = book.id;
        this.createdId.set(id);
      }
      if (!this.shelved) {
        await firstValueFrom(this.books.updateBookShelves(new Set([id]), new Set([shelf]), new Set()));
        this.shelved = true;
      }
      await firstValueFrom(this.metadata.generateCustomCover(id));
      this.messages.add({severity: 'success', summary: this.translations.translate('edition.wishSaved'), detail: this.title.trim()});
      this.ref.close(id);
    } catch {
      this.error.set(this.createdId() == null ? 'edition.createFailed' : this.shelved ? 'edition.coverFailed' : 'edition.shelfFailed');
    } finally {
      this.saving.set(false);
    }
  }
}
