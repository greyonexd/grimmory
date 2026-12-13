import {Pipe, PipeTransform} from '@angular/core';

type TimestampStyle = 'short' | 'medium' | 'mediumDate';

const formats: Record<TimestampStyle, Intl.DateTimeFormatOptions> = {
  short: {dateStyle: 'short', timeStyle: 'short'},
  medium: {dateStyle: 'medium', timeStyle: 'medium'},
  mediumDate: {dateStyle: 'medium'},
};

@Pipe({name: 'localizedDate'})
export class LocalizedDatePipe implements PipeTransform {
  transform(value: string | number | Date | null | undefined, style: TimestampStyle, locale: string): string {
    if (value == null || value === '') return '';
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(locale, formats[style]).format(date);
  }
}
