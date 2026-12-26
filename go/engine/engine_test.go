// Made by Farbod Yekta.
package engine

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

type vector struct {
	Input   Input
	Results []Result
}

// The expected values come from web/core.js (npm run vectors).
func TestMatchesJavaScript(t *testing.T) {
	raw, err := os.ReadFile("../../tests/vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors []vector
	if err := json.Unmarshal(raw, &vectors); err != nil {
		t.Fatal(err)
	}
	for n, v := range vectors {
		got, err := Compare(v.Input)
		if err != nil {
			t.Fatal(err)
		}
		for i := range got {
			got[i].Balances = nil
			if !reflect.DeepEqual(got[i], v.Results[i]) {
				t.Errorf("vector %d, %s: got %+v, want %+v", n, got[i].Plan, got[i], v.Results[i])
			}
		}
	}
}

func TestRejectsBadInput(t *testing.T) {
	good := Debt{Name: "a", Balance: 100, APR: 10, Min: 10}
	for _, in := range []Input{{}, {Debts: []Debt{{Balance: -5}}}, {Debts: []Debt{good}, Extra: -1}, {Debts: []Debt{good}, Lumps: []Lump{{Month: 0, Amount: 5}}}} {
		if _, err := Compare(in); err == nil {
			t.Errorf("expected an error for %+v", in)
		}
	}
	if _, err := Simulate(Input{Debts: []Debt{good}}, "wishful"); err == nil {
		t.Error("expected an error for an unknown plan")
	}
}
