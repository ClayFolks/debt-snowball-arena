// Made by Farbod Yekta.

// Package studio is the Debt Payoff Studio engine: promo APRs, percentage minimums,
// avalanche, snowball and custom priority, consolidation loans and balance transfers.
// It mirrors web/studio.js and python/studio.py; money is whole cents, rates whole basis points.
package studio

import (
	"encoding/json"
	"math"
	"sort"
)

const MaxMonths = 600

// Num accepts a JSON number or an empty string / null (treated as missing).
type Num struct {
	V   float64
	Set bool
}

func (n *Num) UnmarshalJSON(b []byte) error {
	s := string(b)
	if s == "null" || s == "\"\"" {
		n.Set = false
		return nil
	}
	var f float64
	if err := json.Unmarshal(b, &f); err != nil {
		var str string
		if err2 := json.Unmarshal(b, &str); err2 != nil {
			return nil
		}
		n.Set = false
		return nil
	}
	n.V, n.Set = f, true
	return nil
}

type Debt struct {
	Name        string `json:"name"`
	Type        string `json:"type"`
	Balance     Num    `json:"balance"`
	APR         Num    `json:"apr"`
	MinMode     string `json:"minMode"`
	Min         Num    `json:"min"`
	MinPct      Num    `json:"minPct"`
	MinFloor    Num    `json:"minFloor"`
	PromoApr    Num    `json:"promoApr"`
	PromoMonths Num    `json:"promoMonths"`
	RevertApr   Num    `json:"revertApr"`
}

type Lump struct {
	Month  Num `json:"month"`
	Amount Num `json:"amount"`
}

type ConsolidationInput struct {
	APR  *float64 `json:"apr"`
	Term *float64 `json:"term"`
	Fee  *float64 `json:"fee"`
}

type TransferInput struct {
	PromoApr    *float64 `json:"promoApr"`
	PromoMonths *float64 `json:"promoMonths"`
	RevertApr   *float64 `json:"revertApr"`
	Fee         *float64 `json:"fee"`
}

type Input struct {
	Debts         []Debt              `json:"debts"`
	Extra         Num                 `json:"extra"`
	Lumps         []Lump              `json:"lumps"`
	Consolidation *ConsolidationInput `json:"consolidation"`
	Transfer      *TransferInput      `json:"transfer"`
}

type debt struct {
	kind                                string
	balance, apr, min, minPct, minFloor int64
	percent                             bool
	promoApr                            *int64
	promoMonths                         int64
	revertApr                           *int64
}

type scenario struct {
	debts                   []debt
	extra                   int64
	lumps                   map[int]int64
	cApr, cTerm, cFee       int64
	tPromoApr, tPromoMonths int64
	tRevertApr, tFee        int64
}

type Month struct {
	Month     int   `json:"month"`
	Start     int64 `json:"start"`
	Interest  int64 `json:"interest"`
	Payment   int64 `json:"payment"`
	Principal int64 `json:"principal"`
	End       int64 `json:"end"`
}

type Result struct {
	ID            string  `json:"id"`
	Available     bool    `json:"available"`
	Done          bool    `json:"done"`
	Months        int     `json:"months"`
	Interest      int64   `json:"interest"`
	Paid          int64   `json:"paid"`
	InterestSaved *int64  `json:"interestSaved"`
	MonthsSaved   *int    `json:"monthsSaved"`
	Cleared       []*int  `json:"cleared,omitempty"`
	Order         []int   `json:"order,omitempty"`
	Schedule      []Month `json:"schedule"`
	Fee           int64   `json:"fee,omitempty"`
	Payment       int64   `json:"-"`
}

func jsRound(x float64) int64 { return int64(math.Floor(x + 0.5)) }

func clamp(v float64, lo, hi float64) float64 {
	if math.IsNaN(v) {
		v = 0
	}
	return math.Min(hi, math.Max(lo, v))
}

func val(n Num, d float64) float64 {
	if !n.Set {
		return d
	}
	return n.V
}

func cents(v float64) int64 { return jsRound(clamp(v, 0, 1e8) * 100) }
func bps(v float64) int64   { return jsRound(clamp(v, 0, 99.99) * 100) }

func interest(balance, apr int64) int64 { return (balance*apr + 60000) / 120000 }

func normDebt(d Debt) debt {
	promoMonths := int64(0)
	if d.PromoMonths.Set {
		promoMonths = jsRound(clamp(d.PromoMonths.V, 0, MaxMonths))
	}
	hasPromo := promoMonths > 0 && d.PromoApr.Set
	out := debt{
		kind:     d.Type,
		balance:  cents(val(d.Balance, 0)),
		apr:      bps(val(d.APR, 0)),
		percent:  d.MinMode == "percent",
		min:      cents(val(d.Min, 0)),
		minPct:   jsRound(clamp(val(d.MinPct, 0), 0, 100) * 100),
		minFloor: cents(val(d.MinFloor, 25)),
	}
	switch out.kind {
	case "credit_card", "auto", "student", "personal", "mortgage", "other":
	default:
		out.kind = "credit_card"
	}
	if hasPromo {
		p := bps(d.PromoApr.V)
		out.promoApr = &p
		out.promoMonths = promoMonths
	}
	if d.RevertApr.Set {
		r := bps(d.RevertApr.V)
		out.revertApr = &r
	}
	return out
}

func ptr(p *float64, d float64) float64 {
	if p == nil {
		return d
	}
	return *p
}

func normalize(in Input) scenario {
	s := scenario{lumps: map[int]int64{}}
	for i, d := range in.Debts {
		if i >= 30 {
			break
		}
		n := normDebt(d)
		if n.balance > 0 {
			s.debts = append(s.debts, n)
		}
	}
	s.extra = cents(val(in.Extra, 0))
	for i, l := range in.Lumps {
		if i >= 60 {
			break
		}
		m := int(jsRound(clamp(val(l.Month, 0), 0, MaxMonths)))
		a := cents(val(l.Amount, 0))
		if m >= 1 && a > 0 {
			s.lumps[m] += a
		}
	}
	c := in.Consolidation
	if c == nil {
		c = &ConsolidationInput{}
	}
	s.cApr = bps(ptr(c.APR, 11.5))
	s.cTerm = jsRound(clamp(ptr(c.Term, 48), 1, 360))
	s.cFee = jsRound(clamp(ptr(c.Fee, 0), 0, 15) * 100)
	t := in.Transfer
	if t == nil {
		t = &TransferInput{}
	}
	s.tPromoApr = bps(ptr(t.PromoApr, 0))
	s.tPromoMonths = jsRound(clamp(ptr(t.PromoMonths, 18), 0, 60))
	s.tRevertApr = bps(ptr(t.RevertApr, 22.99))
	s.tFee = jsRound(clamp(ptr(t.Fee, 3), 0, 10) * 100)
	return s
}

func rateFor(d debt, m int) int64 {
	if d.promoApr != nil && int64(m) <= d.promoMonths {
		return *d.promoApr
	}
	if d.promoApr != nil && d.revertApr != nil {
		return *d.revertApr
	}
	return d.apr
}

func minimumFor(d debt, balance int64) int64 {
	var m int64
	if d.percent {
		m = (balance*d.minPct + 5000) / 10000
		if d.minFloor > m {
			m = d.minFloor
		}
	} else {
		m = d.min
	}
	if m > balance {
		m = balance
	}
	return m
}

func priority(debts []debt, balances []int64, strategy string, month int) []int {
	idx := make([]int, len(debts))
	for i := range idx {
		idx[i] = i
	}
	switch strategy {
	case "avalanche":
		sort.SliceStable(idx, func(a, b int) bool {
			x, y := idx[a], idx[b]
			rx, ry := rateFor(debts[x], month), rateFor(debts[y], month)
			if rx != ry {
				return rx > ry
			}
			if balances[x] != balances[y] {
				return balances[x] < balances[y]
			}
			return x < y
		})
	case "snowball":
		sort.SliceStable(idx, func(a, b int) bool {
			x, y := idx[a], idx[b]
			if balances[x] != balances[y] {
				return balances[x] < balances[y]
			}
			rx, ry := rateFor(debts[x], month), rateFor(debts[y], month)
			if rx != ry {
				return rx > ry
			}
			return x < y
		})
	}
	return idx
}

func simulate(s scenario, strategy string) Result {
	debts := s.debts
	minimumOnly := strategy == "minimum"
	bal := make([]int64, len(debts))
	base := make([]int64, len(debts))
	var budgetBase int64
	for i, d := range debts {
		bal[i] = d.balance
		base[i] = d.balance
		budgetBase += minimumFor(d, d.balance+interest(d.balance, rateFor(d, 1)))
	}
	cleared := make([]*int, len(debts))
	res := Result{ID: strategy, Available: true}
	m := 0
	any := func() bool {
		for _, b := range bal {
			if b > 0 {
				return true
			}
		}
		return false
	}
	for any() && m < MaxMonths {
		m++
		start := append([]int64(nil), bal...)
		var monthInterest, paid int64
		interests := make([]int64, len(bal))
		for i := range bal {
			if bal[i] > 0 {
				interests[i] = interest(bal[i], rateFor(debts[i], m))
			}
			bal[i] += interests[i]
			monthInterest += interests[i]
		}
		pays := make([]int64, len(bal))
		for i := range bal {
			if bal[i] <= 0 {
				continue
			}
			p := minimumFor(debts[i], bal[i])
			bal[i] -= p
			pays[i] += p
			paid += p
		}
		if !minimumOnly {
			pool := budgetBase + s.extra + s.lumps[m] - paid
			if pool < 0 {
				pool = 0
			}
			for _, i := range priority(debts, bal, strategy, m) {
				if pool <= 0 {
					break
				}
				if bal[i] <= 0 {
					continue
				}
				p := pool
				if bal[i] < p {
					p = bal[i]
				}
				bal[i] -= p
				pool -= p
				pays[i] += p
				paid += p
			}
		}
		for i, b := range bal {
			if b == 0 && cleared[i] == nil && (start[i] > 0 || pays[i] > 0) {
				mm := m
				cleared[i] = &mm
			}
		}
		var st, en int64
		for i := range bal {
			st += start[i]
			en += bal[i]
		}
		res.Interest += monthInterest
		res.Paid += paid
		res.Schedule = append(res.Schedule, Month{Month: m, Start: st, Interest: monthInterest, Payment: paid, Principal: paid - monthInterest, End: en})
	}
	res.Months = m
	res.Done = !any()
	res.Cleared = cleared
	if minimumOnly {
		for i := range debts {
			res.Order = append(res.Order, i)
		}
	} else {
		res.Order = priority(debts, base, strategy, 1)
	}
	return res
}

func loanPayment(principal, apr, term int64) int64 {
	if principal <= 0 {
		return 0
	}
	if apr == 0 {
		return int64(math.Ceil(float64(principal) / float64(term)))
	}
	r := float64(apr) / 120000
	return int64(math.Ceil((float64(principal) * r) / (1 - math.Pow(1+r, float64(-term)))))
}

func consolidation(s scenario) Result {
	var principal0 int64
	for _, d := range s.debts {
		principal0 += d.balance
	}
	fee := (principal0*s.cFee + 5000) / 10000
	bal := principal0 + fee
	payment := loanPayment(bal, s.cApr, s.cTerm)
	res := Result{ID: "consolidation", Available: true, Interest: fee, Fee: fee, Payment: payment}
	m := 0
	for bal > 0 && m < MaxMonths {
		m++
		start := bal
		add := interest(bal, s.cApr)
		bal += add
		p := payment
		if bal < p {
			p = bal
		}
		bal -= p
		res.Interest += add
		res.Paid += p
		res.Schedule = append(res.Schedule, Month{Month: m, Start: start, Interest: add, Payment: p, Principal: p - add, End: bal})
	}
	res.Months = m
	res.Done = bal == 0
	return res
}

func balanceTransfer(s scenario) Result {
	var cards, others []debt
	var cardTotal int64
	for _, d := range s.debts {
		if d.kind == "credit_card" {
			cards = append(cards, d)
			cardTotal += d.balance
		} else {
			others = append(others, d)
		}
	}
	fee := (cardTotal*s.tFee + 5000) / 10000
	if len(cards) == 0 {
		return Result{ID: "transfer", Available: false}
	}
	revert := s.tRevertApr
	td := debt{kind: "credit_card", balance: cardTotal + fee, apr: s.tRevertApr, percent: true, minPct: 200, minFloor: 2500, promoMonths: s.tPromoMonths, revertApr: &revert}
	if s.tPromoMonths > 0 {
		p := s.tPromoApr
		td.promoApr = &p
	}
	sub := s
	sub.debts = append([]debt{td}, others...)
	r := simulate(sub, "avalanche")
	r.ID = "transfer"
	r.Fee = fee
	return r
}

type Comparison struct {
	Baseline      Result   `json:"baseline"`
	Strategies    []Result `json:"strategies"`
	Consolidation Result   `json:"consolidation"`
	Transfer      Result   `json:"transfer"`
}

func CompareAll(in Input) Comparison {
	s := normalize(in)
	base := simulate(s, "minimum")
	enrich := func(r Result) Result {
		if base.Done && r.Done {
			is := base.Interest - r.Interest
			ms := base.Months - r.Months
			r.InterestSaved, r.MonthsSaved = &is, &ms
		}
		return r
	}
	out := Comparison{Baseline: enrich(base), Consolidation: enrich(consolidation(s))}
	for _, st := range []string{"avalanche", "snowball", "custom"} {
		out.Strategies = append(out.Strategies, enrich(simulate(s, st)))
	}
	bt := balanceTransfer(s)
	if bt.Available {
		bt = enrich(bt)
	}
	out.Transfer = bt
	return out
}
