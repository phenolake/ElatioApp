import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

export const p2 = (n: number) => String(n).padStart(2, '0');
export const dmy = (d: string) => d.split('-').reverse().join('-');

/** Opens the phone's calendar. Dates are YYYY-MM-DD. */
export function pickDate(value: string, onPick: (d: string) => void) {
  const [y, m, d] = value.split('-').map(Number);
  DateTimePickerAndroid.open({
    mode: 'date',
    value: new Date(y, m - 1, d, 12),
    onValueChange: (_e, date) => onPick(`${date.getFullYear()}-${p2(date.getMonth() + 1)}-${p2(date.getDate())}`),
  });
}
