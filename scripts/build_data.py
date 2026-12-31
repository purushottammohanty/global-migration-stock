"""Convert the UN DESA International Migrant Stock 2024 workbook into the JSON the site reads.

Usage: python3 scripts/build_data.py path/to/undesa_pd_2024_ims_stock_by_sex_destination_and_origin.xlsx

Regional and income-group subtotals are dropped, and every origin and every
destination is reconciled against the UN's own published totals.
"""
import json
import sys
from pathlib import Path

import openpyxl

YEARS = [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2024]
WORLD = 900
OTHER = 2003             # origin not assigned to a country by the UN
AUS_NZ = 927             # subtotal that carries a data type, so it looks like a country
OUT = Path(__file__).resolve().parent.parent / "docs" / "data" / "migration.json"


def clean(name):
    return name.strip().rstrip("*").strip()


def main(path):
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    rows = [r[:31] for r in book["Table 1"].iter_rows(min_row=12, values_only=True) if r[4] is not None]

    basis = {r[4]: r[3].strip() for r in rows if r[3] and r[4] != AUS_NZ}
    names = {r[4]: clean(r[1]) for r in rows if r[4] in basis}
    origin_names = {r[6]: clean(r[5]) for r in rows if r[6] in basis or r[6] == OTHER}
    names.update({k: v for k, v in origin_names.items() if k not in names})

    bad = [r for r in rows if any(not isinstance(v, (int, float)) for v in r[7:31])]
    if bad:
        print(f"note: {len(bad)} rows have non-numeric cells, e.g. {bad[0]}")

    def num(v):
        return int(v) if isinstance(v, (int, float)) else None

    pairs = [
        [r[6], r[4], [num(v) for v in r[7:15]], [num(v) for v in r[23:31]]]
        for r in rows
        if r[4] in basis and r[6] in origin_names
    ]
    assert len({(p[0], p[1]) for p in pairs}) == len(pairs), "duplicate pairs"

    # Published totals: origin X over the world, and world over destination Y.
    by_origin = {r[6]: [num(v) for v in r[7:15]] for r in rows if r[4] == WORLD and r[6] in origin_names}
    by_dest = {r[4]: [num(v) for v in r[7:15]] for r in rows if r[6] == WORLD and r[4] in basis}
    world = next([num(v) for v in r[7:15]] for r in rows if r[4] == WORLD and r[6] == WORLD)

    problems = []
    for label, key, published in (("origin", 0, by_origin), ("destination", 1, by_dest)):
        sums = {}
        for p in pairs:
            acc = sums.setdefault(p[key], [0] * 8)
            for i, v in enumerate(p[2]):
                acc[i] += v or 0
        for code, total in published.items():
            got = sums.get(code, [0] * 8)
            for i, year in enumerate(YEARS):
                if got[i] != (total[i] or 0):
                    problems.append((label, names[code], year, got[i], total[i]))
    for i, year in enumerate(YEARS):
        got = sum(p[2][i] or 0 for p in pairs)
        if got != world[i]:
            problems.append(("world", "World", year, got, world[i]))

    print(f"{len(basis)} destinations, {len(by_origin)} origins (incl. Other), {len(pairs)} pairs")
    print(f"{len(problems)} totals differ from the published ones")
    for p in sorted(problems, key=lambda p: -abs(p[3] - (p[4] or 0)))[:15]:
        print("  ", p)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "years": YEARS, "names": names, "basis": basis, "world": world,
        "originTotals": by_origin, "destTotals": by_dest, "pairs": pairs,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e6:.2f} MB)")
    if problems:
        sys.exit("Totals do not reconcile")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
