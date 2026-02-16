const TIMETABLES_YEAR_IV = {
    'A': {
        'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ',
    },
    'B': {
        'Monday-1': 'SQT'
    },
    'C': {
        'Monday-1': 'SQT'
    },
    'D': {
        'Monday-1': 'SQT'
    }
};

const TIMETABLES_YEAR_III = {
    'A': {
        'Monday-1': 'CD',
    }
};

const TIMETABLES_YEAR_II = {
    'A': {
        'Monday-1': 'OS',
    }
};

function getSubjects(year, section) {
    const normSection = (section || '').toUpperCase();
    const yearStr = (year || '').toString().toUpperCase();
    const isYearIV = (yearStr === 'IV' || yearStr === '4' || yearStr === 'FOURTH' || yearStr.includes('IV') || yearStr.includes('4'));
    const isYearIII = (yearStr === 'III' || yearStr === '3' || yearStr === 'THIRD' || yearStr.includes('III') || yearStr.includes('3'));
    const isYearII = (yearStr === 'II' || yearStr === '2' || yearStr === 'SECOND' || yearStr.includes('II') || yearStr.includes('2'));

    console.log(`Input: Year=${year}, Section=${section}`);
    console.log(`isYearIV: ${isYearIV}, isYearIII: ${isYearIII}, isYearII: ${isYearII}`);

    let timetable = null;

    if (isYearIV && TIMETABLES_YEAR_IV[normSection]) {
        console.log('Using Year IV Timetable');
        timetable = TIMETABLES_YEAR_IV[normSection];
    } else if (isYearIII && TIMETABLES_YEAR_III[normSection]) {
        console.log('Using Year III Timetable');
        timetable = TIMETABLES_YEAR_III[normSection];
    } else if (isYearII && TIMETABLES_YEAR_II[normSection]) {
        console.log('Using Year II Timetable');
        timetable = TIMETABLES_YEAR_II[normSection];
    }

    if (!timetable) {
        console.log('No timetable found');
        return [];
    }

    const uniqueSubjects = [...new Set(Object.values(timetable))].sort();
    return uniqueSubjects;
}

console.log('--- Testing Year IV ---');
console.log(getSubjects('IV', 'A'));
console.log('--- Testing Year 4 ---');
console.log(getSubjects('4', 'A'));
console.log('--- Testing Year III ---');
console.log(getSubjects('III', 'A'));
