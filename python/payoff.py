#!/usr/bin/env python3
# Made by Farbod Yekta.
"""Write a month-by-month payoff schedule as CSV. Standard library only.

  python3 python/payoff.py tests/sample.json --plan avalanche --start 2027-01 > plan.csv
  python3 python/payoff.py --check          compare this engine with tests/vectors.json
"""
import argparse
import csv
import json
import sys
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

PLANS = ("avalanche", "snowball", "cashflow", "custom", "minimum")
MAX_MONTHS = 600


def whole(value) -> int:
    """Dollars to cents, or percent to basis points."""
    return int((Decimal(str(value)) * 100).quantize(Decimal(1), ROUND_HALF_UP))


def attack_order(debts: list[dict], plan: str) -> list[int]:
    keys = {
        "avalanche": lambda i: (-debts[i]["bps"], debts[i]["balance"]),
        "snowball": lambda i: (debts[i]["balance"], -debts[i]["bps"]),
        "cashflow": lambda i: (not debts[i]["min"], Decimal(debts[i]["balance"]) / debts[i]["min"] if debts[i]["min"] else 0),
    }
    return sorted(range(len(debts)), key=keys.get(plan, lambda i: i))


def simulate(data: dict, plan: str) -> dict:
    if plan not in PLANS:
        raise ValueError(f"plan must be one of: {', '.join(PLANS)}")
    debts = [{"name": d["name"], "balance": whole(d["balance"]), "bps": whole(d["apr"]), "min": whole(d["min"])} for d in data["debts"]]
    if not debts or any(d["balance"] <= 0 or d["bps"] < 0 or d["min"] < 0 for d in debts):
        raise ValueError("each debt needs a balance above 0 and an apr and min of 0 or more")
    lumps: dict[int, int] = {}
    for lump in data.get("lumps", []):
        lumps[lump["month"]] = lumps.get(lump["month"], 0) + whole(lump["amount"])
    order = attack_order(debts, plan)
    balances = [d["balance"] for d in debts]
    budget = sum(d["min"] for d in debts) + whole(data.get("extra", 0))
    cleared: list[int | None] = [None] * len(debts)
    schedule = []
    while any(balances) and len(schedule) < MAX_MONTHS:
        month = len(schedule) + 1
        interest = [(b * d["bps"] + 60_000) // 120_000 for b, d in zip(balances, debts)]
        balances = [b + i for b, i in zip(balances, interest)]
        pays = [min(d["min"], b) for d, b in zip(debts, balances)]
        if plan != "minimum":
            pool = budget + lumps.get(month, 0) - sum(pays)
            for i in order:
                more = min(pool, balances[i] - pays[i])
                pays[i] += more
                pool -= more
        balances = [b - p for b, p in zip(balances, pays)]
        cleared = [c if c or b else month for c, b in zip(cleared, balances)]
        schedule.append({"month": month, "interest": sum(interest), "pays": pays, "balances": balances})
    wins = [c for c in cleared if c]
    return {
        "plan": plan, "done": not any(balances), "months": len(schedule),
        "interest": sum(r["interest"] for r in schedule), "paid": sum(sum(r["pays"]) for r in schedule),
        "order": order, "cleared": cleared, "firstWin": min(wins) if wins else None, "schedule": schedule,
    }


def write_csv(data: dict, result: dict, start: str, out) -> None:
    year, month = map(int, start.split("-"))
    if not 1 <= month <= 12:
        raise ValueError("start must look like 2027-01")
    money = lambda c: f"{c // 100}.{c % 100:02d}"
    writer = csv.writer(out)
    names = [d["name"] for d in data["debts"]]
    writer.writerow(["Month", "Date", "Interest", "Payment", *(f"{n} {what}" for n in names for what in ("payment", "balance")), "Total balance"])
    for row in result["schedule"]:
        at = year * 12 + month - 1 + row["month"] - 1
        cells = [money(v) for pair in zip(row["pays"], row["balances"]) for v in pair]
        writer.writerow([row["month"], f"{at // 12}-{at % 12 + 1:02d}", money(row["interest"]), money(sum(row["pays"])), *cells, money(sum(row["balances"]))])


def check() -> int:
    vectors = json.loads((Path(__file__).resolve().parent.parent / "tests" / "vectors.json").read_text("utf-8"))
    bad = 0
    for n, vector in enumerate(vectors):
        for want in vector["results"]:
            got = simulate(vector["input"], want["plan"])
            del got["schedule"]
            if got != want:
                bad += 1
                print(f"vector {n}, {want['plan']}: got {got}, want {want}", file=sys.stderr)
    print(f"{len(vectors) * len(PLANS) - bad} of {len(vectors) * len(PLANS)} results match")
    return int(bad > 0)


def main() -> int:
    parser = argparse.ArgumentParser(description="Write a debt payoff schedule as CSV.")
    parser.add_argument("file", nargs="?", help="JSON file with debts and extra")
    parser.add_argument("--plan", choices=PLANS, default="avalanche")
    parser.add_argument("--start", default="2027-01", help="month of the first payment, YYYY-MM")
    parser.add_argument("--check", action="store_true", help="compare with the shared test vectors")
    args = parser.parse_args()
    if args.check:
        return check()
    if not args.file:
        parser.error("give a JSON file or --check")
    try:
        data = json.loads(Path(args.file).read_text("utf-8"))
        result = simulate(data, args.plan)
        write_csv(data, result, args.start, sys.stdout)
    except (OSError, ValueError, KeyError) as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    if not result["done"]:
        print(f"warning: not paid off after {MAX_MONTHS} months", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
