import {afterRenderEffect, Component, computed, DestroyRef, ElementRef, inject, OnInit, signal, viewChild} from '@angular/core';
import {TranslocoDirective, TranslocoService} from '@jsverse/transloco';
import {DynamicDialogConfig, DynamicDialogRef} from '@openng/optimus-ui/dynamicdialog';
import {injectMutation} from '@tanstack/angular-query';
import {AppButtonComponent} from '../../../shared/ui/button/app-button.component';
import type {BookCoverTarget} from '../../book/data/book-command.models';
import {BookCommandService} from '../../book/data/book-command.service';
import {withLegacyBookCache} from '../../book/service/book-command-legacy-adapter';
import {invalidateAllLegacyBooks} from '../../book/service/legacy-book-cache';
import {BookService} from '../../book/service/book.service';
import {adjustFrame, FramePoint, INITIAL_FRAME, paintCover} from './cover-frame';

export interface CoverAdjustmentData {
  bookId: number;
  title?: string;
  source: string;
  version: string;
  target: BookCoverTarget;
}

@Component({
  selector: 'app-cover-adjustment',
  imports: [AppButtonComponent, TranslocoDirective],
  templateUrl: './cover-adjustment.component.html',
  styleUrl: './cover-adjustment.component.scss',
})
export class CoverAdjustmentComponent implements OnInit {
  protected readonly data: CoverAdjustmentData = inject(DynamicDialogConfig).data;
  protected readonly ref = inject(DynamicDialogRef);
  private readonly destroyed = inject(DestroyRef);
  private readonly books = inject(BookService);
  private readonly commands = inject(BookCommandService);
  private readonly upload = injectMutation(() => withLegacyBookCache(this.commands.uploadCover(), invalidateAllLegacyBooks));
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly image = signal<HTMLImageElement | null>(null);
  protected readonly frame = signal(INITIAL_FRAME);
  private readonly degrees = new Intl.NumberFormat(inject(TranslocoService).getActiveLang(), {maximumFractionDigits: 1});
  protected readonly zoomPercent = computed(() => Math.round(this.frame().zoom * 100));
  protected readonly angleLabel = computed(() => this.degrees.format(this.frame().angle) + '°');
  protected readonly changed = computed(() => this.frame().zoom !== 1 || this.frame().angle !== 0);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly dragging = signal(false);
  private readonly pointers = new Map<number, FramePoint>();

  constructor() {
    afterRenderEffect(() => {
      const canvas = this.canvas()?.nativeElement;
      const image = this.image();
      if (canvas && image) paintCover(canvas, image, this.frame());
    });
  }

  ngOnInit() { void this.load(); }

  protected async load() {
    this.error.set('');
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = this.data.source;
    try {
      await image.decode();
      if (!this.destroyed.destroyed) this.image.set(image);
    } catch {
      if (!this.destroyed.destroyed) this.error.set('coverAdjust.loadError');
    }
  }

  protected adjust(zoom: number, angle: number, from?: FramePoint, to?: FramePoint) {
    const image = this.image();
    if (!image || this.saving()) return;
    this.frame.set(adjustFrame(image.naturalWidth, image.naturalHeight, this.frame(), zoom, angle, from, to));
  }

  protected reset() { this.frame.set(INITIAL_FRAME); }

  private point(event: PointerEvent): FramePoint {
    const rect = this.canvas()!.nativeElement.getBoundingClientRect();
    const image = this.image()!;
    return {
      x: ((event.clientX - rect.left) / rect.width - 0.5) * image.naturalWidth,
      y: ((event.clientY - rect.top) / rect.height - 0.5) * image.naturalHeight,
    };
  }

  protected start(event: PointerEvent) {
    if (event.button !== 0 || this.saving() || this.pointers.size >= 2) return;
    this.canvas()!.nativeElement.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, this.point(event));
    this.dragging.set(true);
  }

  protected move(event: PointerEvent) {
    const old = this.pointers.get(event.pointerId);
    if (!old || this.saving()) return;
    this.pointers.delete(event.pointerId);
    const anchor = this.pointers.values().next().value;
    const point = this.point(event);
    this.pointers.set(event.pointerId, point);
    const {zoom, angle} = this.frame();
    if (anchor) {
      const distance = (p: FramePoint) => Math.hypot(anchor.x - p.x, anchor.y - p.y);
      const midpoint = (p: FramePoint) => ({x: (anchor.x + p.x) / 2, y: (anchor.y + p.y) / 2});
      if (distance(old) > 0) this.adjust(zoom * distance(point) / distance(old), angle, midpoint(old), midpoint(point));
    } else {
      this.adjust(zoom, angle, old, point);
    }
  }

  protected end(event: PointerEvent) {
    this.pointers.delete(event.pointerId);
    this.dragging.set(this.pointers.size > 0);
  }

  protected keyPan(event: KeyboardEvent) {
    const step = this.image()!.naturalWidth * (event.shiftKey ? 0.05 : 0.01);
    const arrows: Record<string, FramePoint> = {
      ArrowLeft: {x: -step, y: 0}, ArrowRight: {x: step, y: 0},
      ArrowUp: {x: 0, y: -step}, ArrowDown: {x: 0, y: step},
    };
    if (arrows[event.key]) {
      event.preventDefault();
      this.adjust(this.frame().zoom, this.frame().angle, {x: 0, y: 0}, arrows[event.key]);
    }
  }

  protected async save() {
    const image = this.image();
    if (!image || !this.changed() || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const {bookId, target, version} = this.data;
      const book = await this.books.fetchFreshBookDetail(bookId, true);
      const metadata = book.metadata;
      const audio = target === 'audiobook';
      if (!metadata || (audio ? metadata.audiobookCoverLocked : metadata.coverLocked)
          || (audio ? metadata.audiobookCoverUpdatedOn : metadata.coverUpdatedOn) !== version) {
        this.error.set('coverAdjust.changed');
        return;
      }
      const canvas = this.canvas()!.nativeElement;
      paintCover(canvas, image, this.frame());
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.96));
      if (!blob) throw new Error('Image export failed');
      await this.upload.mutateAsync({bookId, target, file: new File([blob], 'cover.jpg', {type: blob.type})});
      this.ref.close(true);
    } catch {
      this.error.set('coverAdjust.saveError');
    } finally {
      this.saving.set(false);
    }
  }
}
