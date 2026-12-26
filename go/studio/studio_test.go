// Made by Farbod Yekta.
package studio

import (
	"encoding/json"
	"os"
	"testing"
)

type vector struct {
	Name     string                    `json:"name"`
	Input    Input                     `json:"input"`
	Expected map[string]map[string]any `json:"expected"`
}

func num(v any) (float64, bool) {
	if v == nil {
		return 0, false
	}
	f, ok := v.(float64)
	return f, ok
}

func TestStudioMatchesVectors(t *testing.T) {
	raw, err := os.ReadFile("../../tests/studio-vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors []vector
	if err := json.Unmarshal(raw, &vectors); err != nil {
		t.Fatal(err)
	}
	for _, v := range vectors {
		c := CompareAll(v.Input)
		all := append([]Result{c.Baseline}, c.Strategies...)
		all = append(all, c.Consolidation, c.Transfer)
		for _, r := range all {
			e, ok := v.Expected[r.ID]
			if !ok {
				t.Errorf("%s: missing %s", v.Name, r.ID)
				continue
			}
			if done, _ := e["done"].(bool); done != r.Done {
				t.Errorf("%s %s: done %v want %v", v.Name, r.ID, r.Done, done)
			}
			if m, ok := num(e["months"]); ok && int(m) != r.Months {
				t.Errorf("%s %s: months %d want %v", v.Name, r.ID, r.Months, m)
			}
			if x, ok := num(e["interest"]); ok && int64(x) != r.Interest {
				t.Errorf("%s %s: interest %d want %v", v.Name, r.ID, r.Interest, x)
			}
			if x, ok := num(e["paid"]); ok && int64(x) != r.Paid {
				t.Errorf("%s %s: paid %d want %v", v.Name, r.ID, r.Paid, x)
			}
			if x, ok := num(e["interestSaved"]); ok {
				if r.InterestSaved == nil || *r.InterestSaved != int64(x) {
					t.Errorf("%s %s: interestSaved %v want %v", v.Name, r.ID, r.InterestSaved, x)
				}
			}
		}
	}
	t.Logf("%d scenarios checked", len(vectors))
}
