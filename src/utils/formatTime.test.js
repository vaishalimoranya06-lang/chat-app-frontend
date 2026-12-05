import formatTimestamp from './formatTime';

const ago = (ms) => new Date(Date.now() - ms).toISOString();

test('relative times with correct pluralisation', () => {
    expect(formatTimestamp(ago(5 * 1000))).toBe('Just now');
    expect(formatTimestamp(ago(60 * 1000))).toBe('1 minute ago');
    expect(formatTimestamp(ago(5 * 60 * 1000))).toBe('5 minutes ago');
    expect(formatTimestamp(ago(3600 * 1000))).toBe('1 hour ago');
    expect(formatTimestamp(ago(2 * 86400 * 1000))).toBe('2 days ago');
});

test('old dates print as a real date, not a raw millisecond number (it called toLocaleString on a number)', () => {
    const out = formatTimestamp('2020-03-15T10:30:00Z');
    expect(out).not.toMatch(/^\d{1,3}(,\d{3})+$/); // e.g. "1,584,268,200,000"
    expect(out).toMatch(/2020/);
});

test('invalid input does not render "Invalid Date"', () => {
    expect(formatTimestamp('not-a-date')).toBe('');
    expect(formatTimestamp(undefined)).toBe('');
});
