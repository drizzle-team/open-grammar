// The checks of DATE, TIME and TIMESTAMP literals, from the manual page "Date and Time Literals" and the answers of the
// servers. The servers read the groups of digits and allow any punctuation and white space between them. A literal
// that they cannot read is error 1525.

function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** A year of two digits is 1970 to 2069. */
function isValidDay(yearText: string, monthText: string, dayText: string): boolean {
	const year = yearText.length > 2
		? Number(yearText)
		: Number(yearText) < 70
		? 2000 + Number(yearText)
		: 1900 + Number(yearText);
	const month = Number(monthText);
	const day = Number(dayText);
	const days = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
	return month >= 1 && month <= 12 && day >= 1 && day <= days;
}

/**
 * The groups of digits, or null when the text holds a letter other than the T between a date and a time, or ends with
 * a sign other than a point.
 */
function groupsOf(text: string): string[] | null {
	if (/[^\d\s\p{P}\p{S}T]/u.test(text) || /T.*T/.test(text) || /[^\d\s.]$/.test(text)) return null;
	return text.match(/\d+/g) ?? [];
}

/** The groups of the date and the groups after it, or null. */
function splitDate(groups: readonly string[]): { readonly rest: string[] } | null {
	const [first] = groups;
	if (first === undefined) return null;
	if (first.length >= 5) {
		const digits = first.length >= 14 ? first.slice(0, 8) : first.length >= 12 ? first.slice(0, 6) : first;
		if (digits.length !== 8 && digits.length !== 6) return null;
		const yearLength = digits.length - 4;
		if (
			!isValidDay(digits.slice(0, yearLength), digits.slice(yearLength, yearLength + 2), digits.slice(yearLength + 2))
		) return null;
		const time = first.slice(digits.length);
		return { rest: [...(time === '' ? [] : [time.slice(0, 2), time.slice(2, 4), time.slice(4)]), ...groups.slice(1)] };
	}
	if (groups.length < 3 || !isValidDay(groups[0], groups[1], groups[2])) return null;
	return { rest: groups.slice(3) };
}

function isValidClock(groups: readonly string[], maxHours: number): boolean {
	if (groups.length === 0 || groups.length > 4) return false;
	if (groups[0].length > 2 && groups.length <= 2) {
		const padded = groups[0].padStart(6, '0');
		return Number(padded.slice(0, -4)) <= maxHours && Number(padded.slice(-4, -2)) < 60
			&& Number(padded.slice(-2)) < 60;
	}
	return Number(groups[0]) <= maxHours && Number(groups[1] ?? 0) < 60 && Number(groups[2] ?? 0) < 60;
}

export function isValidDate(text: string): boolean {
	const groups = groupsOf(text);
	if (groups === null || /T/.test(text)) return false;
	const date = splitDate(groups);
	return date !== null && date.rest.length === 0;
}

/** The servers allow 838 hours, also with days before the hours. */
export function isValidTime(text: string): boolean {
	const value = text.trim().replace(/^-/, '');
	const groups = groupsOf(value);
	if (groups === null || groups.length === 0) return false;
	const withDays = /^(\d+)\s+\d/.exec(value);
	if (withDays !== null) {
		const [, ...clock] = groups;
		return isValidClock(clock, 838) && Number(groups[0]) * 24 + Number(clock[0]) <= 838;
	}
	return isValidClock(groups, 838);
}

/** A date and a time of day, with a time zone offset such as `+05:30` directly after the time. */
export function isValidDateTime(text: string): boolean {
	const value = text.trim();
	if (/\s[+-]\d/.test(value)) return false;
	const zone = /[+-]\d{2}:\d{2}$/.exec(value);
	const groups = groupsOf(zone === null ? value : value.slice(0, zone.index));
	if (groups === null) return false;
	const date = splitDate(groups);
	if (date === null || date.rest.length === 0) return false;
	return isValidClock(date.rest, 23);
}
