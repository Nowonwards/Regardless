import { getLocalDayKey } from '@/components/calendar/CalendarView';
import { addMonths, format } from 'date-fns';

describe('Calendar local day key & month navigation', () => {
  it('formats day keys using the local calendar date instead of UTC slicing', () => {
    // Arrange: construct a local date at 00:30 local time (which may be previous day in UTC)
    const localEarlyMorning = new Date(2026, 11, 27, 0, 30, 0);

    // Act
    const key = getLocalDayKey(localEarlyMorning);

    // Assert
    expect(key).toBe(format(localEarlyMorning, 'yyyy-MM-dd'));
    expect(key).toBe('2026-12-27');
  });

  it('steps calendar months accurately across 31-day and 28-day boundaries', () => {
    // Arrange
    const jan31 = new Date(2026, 0, 31, 12, 0, 0);

    // Act
    const feb = addMonths(jan31, 1);
    const mar = addMonths(feb, 1);

    // Assert
    expect(getLocalDayKey(feb)).toBe('2026-02-28');
    expect(getLocalDayKey(mar)).toBe('2026-03-28');
  });
});
