#!/usr/bin/env python3
# Made by Farbod Yekta.
"""Debt Payoff Studio analytics: the same portfolio engine as web/studio.js.

  python3 python/studio.py scenario.json            strategy comparison table
  python3 python/studio.py scenario.json --json     full results as JSON
  python3 python/studio.py --check                  compare with tests/studio-vectors.json
"""
import json
import math
import sys
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

MAX_MONTHS = 600
TYPES = ("credit_card", "auto", "student", "personal", "mortgage", "other")
STRATEGIES = ("avalanche", "snowball", "custom")


def num(v, d=0.0):
    try:
        n = float(v)
    except (TypeError, ValueError):
        return d
    return n if math.isfinite(n) else d


def clamp(v, lo, hi, d=0.0):
    return min(hi, max(lo, num(v, d)))


def js_round(x):
    """JavaScript Math.round: halves go toward +infinity."""
    return math.floor(x + 0.5)


def to_cents(v):
    return js_round(clamp(v, 0, 1e8) * 100)


def bps(v):
    return js_round(clamp(v, 0, 99.99) * 100)


def blank(v):
    return v is None or v == ""


def monthly_interest(balance, apr_bps):
    return (balance * apr_bps + 60000) // 120000


def normalize_debt(d, i=0):
    d = d if isinstance(d, dict) else {}
    promo_months = 0 if blank(d.get("promoMonths")) else js_round(clamp(d.get("promoMonths"), 0, MAX_MONTHS))
    has_promo = promo_months > 0 and not blank(d.get("promoApr"))
    return {
        "name": str(d.get("name") or f"Debt {i + 1}")[:48],
        "type": d.get("type") if d.get("type") in TYPES else "credit_card",
        "balance": to_cents(d.get("balance")),
        "aprBps": bps(d.get("apr")),
        "minMode": "percent" if d.get("minMode") == "percent" else "dollar",
        "min": to_cents(d.get("min")),
        "minPctBps": js_round(clamp(d.get("minPct"), 0, 100) * 100),
        "minFloor": to_cents(25 if d.get("minFloor") is None else d.get("minFloor")),
        "promoAprBps": bps(d.get("promoApr")) if has_promo else None,
        "promoMonths": promo_months if has_promo else 0,
        "revertAprBps": None if blank(d.get("revertApr")) else bps(d.get("revertApr")),
    }


def normalize(src):
    src = src if isinstance(src, dict) else {}
    debts = [normalize_debt(d, i) for i, d in enumerate((src.get("debts") or [])[:30])]
    debts = [d for d in debts if d["balance"] > 0]
    lumps = {}
    for l in (src.get("lumps") or [])[:60]:
        l = l if isinstance(l, dict) else {}
        month = js_round(clamp(l.get("month"), 0, MAX_MONTHS))
        amount = to_cents(l.get("amount"))
        if month >= 1 and amount > 0:
            lumps[month] = lumps.get(month, 0) + amount
    c = src.get("consolidation") if isinstance(src.get("consolidation"), dict) else {}
    b = src.get("transfer") if isinstance(src.get("transfer"), dict) else {}
    pick = lambda obj, key, default: default if obj.get(key) is None else obj.get(key)
    return {
        "debts": debts,
        "extra": to_cents(src.get("extra")),
        "lumps": lumps,
        "consolidation": {
            "aprBps": bps(pick(c, "apr", 11.5)),
            "term": js_round(clamp(pick(c, "term", 48), 1, 360, 48)),
            "feeBps": js_round(clamp(pick(c, "fee", 0), 0, 15) * 100),
        },
        "transfer": {
            "promoAprBps": bps(pick(b, "promoApr", 0)),
            "promoMonths": js_round(clamp(pick(b, "promoMonths", 18), 0, 60, 18)),
            "revertAprBps": bps(pick(b, "revertApr", 22.99)),
            "feeBps": js_round(clamp(pick(b, "fee", 3), 0, 10) * 100),
        },
    }


def rate_for(d, m):
    if d["promoAprBps"] is not None and m <= d["promoMonths"]:
        return d["promoAprBps"]
    if d["promoAprBps"] is not None and d["revertAprBps"] is not None:
        return d["revertAprBps"]
    return d["aprBps"]


def minimum_for(d, balance):
    if d["minMode"] == "percent":
        m = max(d["minFloor"], (balance * d["minPctBps"] + 5000) // 10000)
    else:
        m = d["min"]
    return min(m, balance)


def priority_order(debts, strategy, month=1):
    idx = list(range(len(debts)))
    if strategy == "avalanche":
        return sorted(idx, key=lambda i: (-rate_for(debts[i], month), debts[i]["balance"], i))
    if strategy == "snowball":
        return sorted(idx, key=lambda i: (debts[i]["balance"], -rate_for(debts[i], month), i))
    return idx


def simulate(s, strategy):
    debts, extra, lumps = s["debts"], s["extra"], s["lumps"]
    minimum_only = strategy == "minimum"
    bal = [d["balance"] for d in debts]
    base_min = [minimum_for(d, d["balance"] + monthly_interest(d["balance"], rate_for(d, 1))) for d in debts]
    budget_base = sum(base_min)
    cleared = [None] * len(debts)
    schedule = []
    total_interest = total_paid = m = 0
    while any(b > 0 for b in bal) and m < MAX_MONTHS:
        m += 1
        start = list(bal)
        interest = [monthly_interest(b, rate_for(debts[i], m)) if b > 0 else 0 for i, b in enumerate(bal)]
        month_interest = sum(interest)
        bal = [b + x for b, x in zip(bal, interest)]
        pays = [0] * len(bal)
        paid = 0
        for i, b in enumerate(bal):
            if b <= 0:
                continue
            p = minimum_for(debts[i], b)
            bal[i] -= p
            pays[i] += p
            paid += p
        if not minimum_only:
            pool = max(0, budget_base + extra + lumps.get(m, 0) - paid)
            order = priority_order([{**d, "balance": bal[i]} for i, d in enumerate(debts)], strategy, m)
            for i in order:
                if pool <= 0:
                    break
                if bal[i] <= 0:
                    continue
                p = min(pool, bal[i])
                bal[i] -= p
                pool -= p
                pays[i] += p
                paid += p
        for i, b in enumerate(bal):
            if b == 0 and cleared[i] is None and (start[i] > 0 or pays[i] > 0):
                cleared[i] = m
        total_interest += month_interest
        total_paid += paid
        schedule.append({"month": m, "start": sum(start), "interest": month_interest, "payment": paid, "principal": paid - month_interest, "end": sum(bal)})
    return {"id": strategy, "done": all(b == 0 for b in bal), "months": m, "interest": total_interest, "paid": total_paid,
            "remaining": sum(bal), "cleared": cleared,
            "order": list(range(len(debts))) if minimum_only else priority_order(debts, strategy, 1), "schedule": schedule}


def loan_payment(principal, apr_bps, term):
    if principal <= 0:
        return 0
    if apr_bps == 0:
        return math.ceil(principal / term)
    r = apr_bps / 120000
    return math.ceil((principal * r) / (1 - (1 + r) ** -term))


def consolidation(s):
    c = s["consolidation"]
    principal0 = sum(d["balance"] for d in s["debts"])
    fee = (principal0 * c["feeBps"] + 5000) // 10000
    bal = principal0 + fee
    payment = loan_payment(bal, c["aprBps"], c["term"])
    interest, paid, m = fee, 0, 0
    schedule = []
    while bal > 0 and m < MAX_MONTHS:
        m += 1
        start = bal
        add = monthly_interest(bal, c["aprBps"])
        bal += add
        p = min(payment, bal)
        bal -= p
        interest += add
        paid += p
        schedule.append({"month": m, "start": start, "interest": add, "payment": p, "principal": p - add, "end": bal})
    return {"id": "consolidation", "done": bal == 0, "months": m, "interest": interest, "paid": paid, "fee": fee,
            "principal": principal0 + fee, "payment": payment, "remaining": bal, "schedule": schedule}


def balance_transfer(s):
    t = s["transfer"]
    cards = [d for d in s["debts"] if d["type"] == "credit_card"]
    others = [d for d in s["debts"] if d["type"] != "credit_card"]
    card_total = sum(d["balance"] for d in cards)
    fee = (card_total * t["feeBps"] + 5000) // 10000
    if not cards:
        return {"id": "transfer", "available": False, "done": False, "months": 0, "interest": 0, "paid": 0, "fee": 0, "schedule": []}
    td = {"name": "Balance transfer card", "type": "credit_card", "balance": card_total + fee, "aprBps": t["revertAprBps"],
          "minMode": "percent", "min": 0, "minPctBps": 200, "minFloor": 2500,
          "promoAprBps": t["promoAprBps"] if t["promoMonths"] > 0 else None, "promoMonths": t["promoMonths"], "revertAprBps": t["revertAprBps"]}
    r = simulate({**s, "debts": [td, *others]}, "avalanche")
    return {**r, "id": "transfer", "available": True, "fee": fee, "transferred": card_total}


def compare_all(src):
    s = normalize(src)
    baseline = simulate(s, "minimum")

    def enrich(r):
        ok = baseline["done"] and r["done"]
        return {**r, "interestSaved": baseline["interest"] - r["interest"] if ok else None, "monthsSaved": baseline["months"] - r["months"] if ok else None}

    bt = balance_transfer(s)
    return {"baseline": enrich(baseline), "strategies": [enrich(simulate(s, st)) for st in STRATEGIES],
            "consolidation": enrich(consolidation(s)), "transfer": enrich(bt) if bt["available"] else bt}


def summary(result):
    out = {}
    for r in [result["baseline"], *result["strategies"], result["consolidation"], result["transfer"]]:
        out[r["id"]] = {k: r.get(k) for k in ("done", "months", "interest", "paid", "interestSaved", "monthsSaved")}
    return out


def main(argv):
    root = Path(__file__).resolve().parent.parent
    if "--check" in argv:
        vectors = json.loads((root / "tests" / "studio-vectors.json").read_text())
        bad = 0
        for v in vectors:
            got = summary(compare_all(v["input"]))
            if got != v["expected"]:
                bad += 1
                print("mismatch for", v.get("name"), file=sys.stderr)
        print(f"{len(vectors) - bad} of {len(vectors)} scenarios match")
        return 1 if bad else 0
    files = [a for a in argv if not a.startswith("--")]
    if not files:
        print(__doc__)
        return 1
    result = compare_all(json.loads(Path(files[0]).read_text()))
    if "--json" in argv:
        print(json.dumps(result, indent=2))
        return 0
    print(f"{'Strategy':<22}{'Months':>8}{'Interest':>14}{'Saved':>14}")
    for r in [*result["strategies"], result["consolidation"], result["transfer"], result["baseline"]]:
        saved = r.get("interestSaved")
        print(f"{r['id']:<22}{r['months']:>8}{r['interest'] / 100:>14,.2f}{'' if saved is None else format(saved / 100, ',.2f'):>14}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
