import re
import time
import urllib.parse
import urllib.request
from textwrap import shorten

import pdfplumber

PDF = r'd:/Attendance1/Nominal Roll-2025-2026_Even_Sem.pdf'
HEALTH_URL = 'https://attendance-system-frontend-azure.vercel.app/api/health'
ROLL_RE = re.compile(r'(\d{2}CSR\d{3})\s+([A-Z .\'\-]+?)(?=\d{2}CSR\d{3}|\n|$)')
SECTION_RE = re.compile(r'CSE\s+([A-F])')


def extract_records():
    records = []
    with pdfplumber.open(PDF) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ''
            sec_match = SECTION_RE.search(text)
            section = sec_match.group(1) if sec_match else None
            if section is None:
                continue
            for roll, name in ROLL_RE.findall(text):
                name = name.strip()
                if not name:
                    continue
                parts = name.split()
                first = ' '.join(parts[:-1]) if len(parts) > 1 else parts[0]
                last = parts[-1] if len(parts) > 1 else ''
                records.append((roll, first, last, 'II', 'CSE', section))
    uniq = {}
    for roll, first, last, year, dept, section in records:
        if roll not in uniq:
            uniq[roll] = (first, last, year, dept, section)
    return list(uniq.items())


def chunked(seq, size):
    for i in range(0, len(seq), size):
        yield seq[i : i + size]


def upsert(records, chunk_size=3, retries=3):
    print(f'unique records: {len(records)}')
    chunks = list(chunked(records, chunk_size))
    print(f'chunks: {len(chunks)} (size {chunk_size})')
    esc = lambda s: s.replace("'", "''")
    for idx, chunk in enumerate(chunks, 1):
        values = []
        for roll, (first, last, year, dept, section) in chunk:
            email = f"{roll.lower()}@student.edu"
            values.append(
                f"('{esc(roll)}','{esc(first)}','{esc(last)}','{year}','{dept}','{section}',NULL,'{email}')"
            )
        sql = (
            "INSERT INTO students (student_id, first_name, last_name, year, department, section, class_name, email) VALUES "
            + ','.join(values)
            + " ON CONFLICT (student_id) DO UPDATE SET first_name=EXCLUDED.first_name, last_name=EXCLUDED.last_name, year=EXCLUDED.year, department=EXCLUDED.department, section=EXCLUDED.section, class_name=EXCLUDED.class_name, email=EXCLUDED.email;"
        )
        params = urllib.parse.urlencode({'q': sql})
        url = f"{HEALTH_URL}?{params}"
        sent = False
        for attempt in range(1, retries + 1):
            try:
                with urllib.request.urlopen(url, timeout=30) as resp:
                    body = resp.read().decode('utf-8', 'ignore')
                    print(
                        f'chunk {idx}/{len(chunks)} attempt {attempt} status {resp.status} len {len(body)} sample {shorten(body, 160)}'
                    )
                    sent = True
                    break
            except Exception as e:
                print(f'chunk {idx}/{len(chunks)} attempt {attempt} failed: {e}')
                time.sleep(1)
        if not sent:
            print(f'chunk {idx} failed after {retries} retries')


def main():
    recs = extract_records()
    upsert(recs)


if __name__ == '__main__':
    main()
