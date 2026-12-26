// Made by Farbod Yekta.

// Command arena compares debt payoff plans from a JSON file, or serves them over HTTP.
//
//	go run . ../tests/sample.json
//	go run . -serve :8080
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"text/tabwriter"
	"time"

	"github.com/ClayFolks/debt-snowball-arena/go/engine"
)

func main() {
	addr := flag.String("serve", "", "serve the REST API on this address, for example :8080")
	flag.Usage = func() {
		fmt.Fprintln(os.Stderr, "usage: arena [-serve :8080] [debts.json]   (reads standard input when no file is given)")
	}
	flag.Parse()
	if *addr != "" {
		srv := &http.Server{Addr: *addr, Handler: handler(), ReadTimeout: 5 * time.Second, WriteTimeout: 10 * time.Second}
		log.Printf("listening on %s", *addr)
		log.Fatal(srv.ListenAndServe())
	}
	in := io.Reader(os.Stdin)
	if flag.NArg() > 0 {
		f, err := os.Open(flag.Arg(0))
		if err != nil {
			log.Fatal(err)
		}
		defer f.Close()
		in = f
	}
	var input engine.Input
	if err := json.NewDecoder(in).Decode(&input); err != nil {
		log.Fatalf("could not read the JSON: %v", err)
	}
	results, err := engine.Compare(input)
	if err != nil {
		log.Fatal(err)
	}
	w := tabwriter.NewWriter(os.Stdout, 0, 0, 3, ' ', 0)
	fmt.Fprintln(w, "PLAN\tMONTHS\tINTEREST\tTOTAL PAID\tFIRST DEBT GONE")
	for _, r := range results {
		months, first := fmt.Sprint(r.Months), "never"
		if !r.Done {
			months = "never"
		}
		if r.FirstWin != nil {
			first = fmt.Sprintf("month %d", *r.FirstWin)
		}
		fmt.Fprintf(w, "%s\t%s\t$%.2f\t$%.2f\t%s\n", r.Plan, months, float64(r.Interest)/100, float64(r.Paid)/100, first)
	}
	w.Flush()
}

func handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) { send(w, http.StatusOK, map[string]bool{"ok": true}) })
	mux.HandleFunc("POST /compare", func(w http.ResponseWriter, r *http.Request) {
		var input engine.Input
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 100_000)).Decode(&input); err != nil {
			status, message := http.StatusBadRequest, "body must be valid JSON"
			var big *http.MaxBytesError
			if errors.As(err, &big) {
				status, message = http.StatusRequestEntityTooLarge, "body is too large"
			}
			send(w, status, map[string]string{"error": message})
			return
		}
		results, err := engine.Compare(input)
		if err != nil {
			send(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		send(w, http.StatusOK, map[string]any{"results": results})
	})
	return mux
}

func send(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Print(err)
	}
}
