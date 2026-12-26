// Made by Farbod Yekta.

// Package engine compares debt payoff plans month by month.
// Money is whole cents and rates are whole basis points, so results match web/core.js exactly.
package engine

import (
	"errors"
	"fmt"
	"math"
	"sort"
)

// MaxMonths is where a plan that never finishes is stopped.
const MaxMonths = 600

// Plans lists every strategy the engine knows.
var Plans = []string{"avalanche", "snowball", "cashflow", "custom", "minimum"}

// Debt is one balance in dollars, as people type it.
type Debt struct {
	Name    string  `json:"name"`
	Balance float64 `json:"balance"`
	APR     float64 `json:"apr"`
	Min     float64 `json:"min"`
}

// Lump is a one-time payment in a given month (1 = first month).
type Lump struct {
	Month  int     `json:"month"`
	Amount float64 `json:"amount"`
}

// Input is everything a comparison needs.
type Input struct {
	Debts []Debt  `json:"debts"`
	Extra float64 `json:"extra"`
	Lumps []Lump  `json:"lumps,omitempty"`
}

// Result is the outcome of one plan. Money is in cents.
type Result struct {
	Plan     string  `json:"plan"`
	Done     bool    `json:"done"`
	Months   int     `json:"months"`
	Interest int64   `json:"interest"`
	Paid     int64   `json:"paid"`
	Order    []int   `json:"order"`
	Cleared  []*int  `json:"cleared"`
	FirstWin *int    `json:"firstWin"`
	Balances []int64 `json:"-"` // total balance after each month
}

type account struct{ balance, bps, min int64 }

func cents(v float64) int64 { return int64(math.Round(v * 100)) }

func ok(v, max float64) bool { return v >= 0 && v <= max } // false for NaN too

// Validate reports the first problem with the input.
func (in Input) Validate() error {
	if len(in.Debts) == 0 || len(in.Debts) > 20 {
		return errors.New("debts must hold 1 to 20 items")
	}
	for i, d := range in.Debts {
		if !(d.Balance > 0) || !ok(d.Balance, 1e7) || !ok(d.APR, 99.99) || !ok(d.Min, 1e6) {
			return fmt.Errorf("debt %d needs a balance above 0, an apr from 0 to 99.99 and a min of 0 or more", i+1)
		}
	}
	if !ok(in.Extra, 1e6) {
		return errors.New("extra must be 0 or more")
	}
	for _, l := range in.Lumps {
		if l.Month < 1 || l.Month > MaxMonths || !ok(l.Amount, 1e7) {
			return fmt.Errorf("each lump needs a month from 1 to %d and an amount of 0 or more", MaxMonths)
		}
	}
	return nil
}

func attackOrder(debts []account, plan string) []int {
	order := make([]int, len(debts))
	for i := range order {
		order[i] = i
	}
	sort.SliceStable(order, func(x, y int) bool {
		a, b := debts[order[x]], debts[order[y]]
		switch plan {
		case "avalanche":
			if a.bps != b.bps {
				return a.bps > b.bps
			}
			return a.balance < b.balance
		case "snowball":
			if a.balance != b.balance {
				return a.balance < b.balance
			}
			return a.bps > b.bps
		case "cashflow":
			if a.min == 0 || b.min == 0 {
				return a.min != 0 && b.min == 0
			}
			return a.balance*b.min < b.balance*a.min
		}
		return false
	})
	return order
}

// Simulate runs one plan: interest, then every minimum, then all spare money to the current target.
func Simulate(in Input, plan string) (Result, error) {
	known := false
	for _, p := range Plans {
		known = known || p == plan
	}
	if !known {
		return Result{}, fmt.Errorf("unknown plan %q", plan)
	}
	if err := in.Validate(); err != nil {
		return Result{}, err
	}
	debts := make([]account, len(in.Debts))
	budget, left := cents(in.Extra), int64(0)
	for i, d := range in.Debts {
		debts[i] = account{cents(d.Balance), cents(d.APR), cents(d.Min)}
		budget += debts[i].min
		left += debts[i].balance
	}
	lumps := map[int]int64{}
	for _, l := range in.Lumps {
		lumps[l.Month] += cents(l.Amount)
	}
	res := Result{Plan: plan, Order: attackOrder(debts, plan), Cleared: make([]*int, len(debts))}
	for left > 0 && res.Months < MaxMonths {
		res.Months++
		month, payment := res.Months, int64(0)
		for i := range debts {
			d := &debts[i]
			charge := (d.balance*d.bps + 60000) / 120000
			d.balance += charge
			res.Interest += charge
			p := min(d.min, d.balance)
			d.balance -= p
			payment += p
		}
		if plan != "minimum" {
			pool := budget + lumps[month] - payment
			for _, i := range res.Order {
				p := min(pool, debts[i].balance)
				debts[i].balance -= p
				pool -= p
				payment += p
			}
		}
		left = 0
		for i := range debts {
			left += debts[i].balance
			if debts[i].balance == 0 && res.Cleared[i] == nil {
				m := month
				res.Cleared[i] = &m
				if res.FirstWin == nil {
					res.FirstWin = &m
				}
			}
		}
		res.Paid += payment
		res.Balances = append(res.Balances, left)
	}
	res.Done = left == 0
	return res, nil
}

// Compare runs every plan.
func Compare(in Input) ([]Result, error) {
	out := make([]Result, 0, len(Plans))
	for _, p := range Plans {
		r, err := Simulate(in, p)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, nil
}
