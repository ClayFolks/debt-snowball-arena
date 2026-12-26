// Made by Farbod Yekta.
import React, { useMemo, useState } from "react";
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { calendar, normalize, PLANS, simulate, verdict } from "./src/core";
import type { DebtInput, Run } from "./src/core";
import { usePro } from "./src/pro";
import data from "./data/examples.json";

const FREE_DEBTS = 3;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COLORS = ["#2f7ec7", "#e0a100", "#2e8f6b", "#b4527f", "#7a63c4", "#d9703a", "#4aa3a8", "#8a6d4b"];
const usd = (cents: number) => "$" + String(Math.round(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const plural = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
const now = new Date();
const firstMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
const start = firstMonth.getFullYear() + "-" + (firstMonth.getMonth() + 1);
const date = (month: number | null) => { if (month === null) return "Never"; const [y, m] = calendar(start, month); return MONTHS[m - 1] + " " + y; };

function StrategyCard({ run, title, rule, color, tint }: { run: Run; title: string; rule: string; color: string; tint: string }) {
  return (
    <View style={[s.side, { backgroundColor: tint }]}>
      <Text style={[s.sideTitle, { color }]}>{title}</Text>
      <Text style={s.quiet}>{rule}</Text>
      <Text style={[s.date, { color }]}>{run.done ? date(run.months) : "Never"}</Text>
      <Text style={s.body}>Interest <Text style={s.bold}>{run.done ? usd(run.interest) : "no end"}</Text></Text>
      <Text style={s.body}>First debt cleared <Text style={s.bold}>{date(run.firstWin)}</Text></Text>
    </View>
  );
}

function headline(a: Run, b: Run): string {
  const v = verdict(a, b);
  if (v.winner === null) return a.done ? "Only the avalanche gets you to zero." : "These payments never clear the debt.";
  if (v.winner === "tie") return "It is a tie: both plans cost the same.";
  const faster = v.winner === "avalanche" ? v.months : -v.months;
  return (v.winner === "avalanche" ? "Avalanche" : "Snowball") + " saves " + usd(v.saved) + (faster > 0 ? " and finishes " + plural(faster, "month") + " sooner." : " in interest.");
}

export default function App() {
  const pro = usePro();
  const [debts, setDebts] = useState<DebtInput[]>(data.examples[0].debts);
  const [extra, setExtra] = useState(String(data.examples[0].extra));
  const active = pro.unlocked ? debts : debts.slice(0, FREE_DEBTS);
  const clean = useMemo(() => normalize({ debts: active, extra }), [active, extra]);
  const runs = useMemo(() => PLANS.map((p) => ({ ...p, run: simulate(clean, p.id) })), [clean]);
  const [a, b] = [runs[0].run, runs[1].run];

  const edit = (i: number, key: keyof DebtInput, value: string) => setDebts(debts.map((d, n) => (n === i ? { ...d, [key]: value } : d)));
  const add = () => { if (debts.length < FREE_DEBTS || pro.need("More than three debts")) setDebts([...debts, { name: "New debt", balance: 1000, apr: 20, min: 35 }]); };

  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="light" />
      <View style={s.top}>
        <Text style={s.h1}>Debt Payoff Arena</Text>
        <Pressable accessibilityRole="button" style={s.proButton} onPress={pro.open}><Text style={s.proText}>{pro.unlocked ? "Pro" : "Unlock Pro"}</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Text style={s.verdict}>{clean.debts.length ? headline(a, b) : "Enter a balance to compare payoff strategies."}</Text>
        {clean.debts.length > 0 && (
          <View style={s.sides}>
            <StrategyCard run={a} title="Avalanche" rule="Highest APR first" color="#1559b5" tint="#e2edfb" />
            <StrategyCard run={b} title="Snowball" rule="Smallest first" color="#c2410c" tint="#fdeadf" />
          </View>
        )}

        <Text style={s.h2}>Your debts</Text>
        {active.map((d, i) => (
          <View key={i} style={[s.debt, { borderColor: COLORS[i % COLORS.length] }]}>
            <View style={s.row}>
              <TextInput accessibilityLabel="Debt name" style={[s.input, s.name]} value={d.name} onChangeText={(v) => edit(i, "name", v)} />
              {debts.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel={"Remove " + d.name} style={s.remove} onPress={() => setDebts(debts.filter((_, n) => n !== i))}><Text style={s.bold}>×</Text></Pressable>}
            </View>
            <View style={s.row}>
              {([["balance", "Balance ($)"], ["apr", "APR (%)"], ["min", "Minimum ($)"]] as const).map(([key, label]) => (
                <View key={key} style={s.flex}>
                  <Text style={s.quiet}>{label}</Text>
                  <TextInput accessibilityLabel={d.name + " " + label} style={s.input} keyboardType="decimal-pad" value={String(d[key])} onChangeText={(v) => edit(i, key, v)} />
                </View>
              ))}
            </View>
          </View>
        ))}
        <Pressable accessibilityRole="button" style={s.button} onPress={add}><Text style={s.bold}>Add a debt{!pro.unlocked && debts.length >= FREE_DEBTS ? " (Pro)" : ""}</Text></Pressable>
        <Text style={s.h2}>Extra each month ($)</Text>
        <TextInput accessibilityLabel="Extra each month" style={s.input} keyboardType="decimal-pad" value={extra} onChangeText={setExtra} />

        <Text style={s.h2}>Every plan</Text>
        {pro.unlocked ? runs.map(({ id, label, rule, run }) => (
          <View key={id} style={s.plan}>
            <View style={s.flex}><Text style={[s.body, s.bold]}>{label}</Text><Text style={s.quiet}>{rule}</Text></View>
            <View><Text style={[s.body, s.bold, s.end]}>{run.done ? date(run.months) : "Never"}</Text><Text style={[s.quiet, s.end]}>{run.done ? usd(run.interest) + " interest" : "no end"}</Text></View>
          </View>
        )) : <Pressable accessibilityRole="button" style={s.button} onPress={() => pro.need("Comparing all five plans")}><Text style={s.bold}>Compare all five plans {"\u{1F512}"}</Text></Pressable>}
        <Text style={[s.quiet, s.foot]}>Assumes fixed rates and minimums and no new charges. A planning tool, not financial advice.</Text>
      </ScrollView>
      {pro.sheet}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#e9f0f5" },
  top: { backgroundColor: "#10263b", paddingHorizontal: 16, paddingTop: 28, paddingBottom: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  h1: { color: "#fff", fontSize: 22, fontWeight: "800" },
  proButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: "#fff" },
  proText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  content: { padding: 16, paddingBottom: 48 },
  verdict: { fontSize: 25, lineHeight: 31, fontWeight: "800", color: "#10263b", marginBottom: 14 },
  sides: { flexDirection: "row", gap: 8 },
  side: { flex: 1, padding: 12, borderRadius: 8 },
  sideTitle: { fontSize: 18, fontWeight: "800" },
  date: { fontSize: 25, fontWeight: "800", marginVertical: 6 },
  body: { fontSize: 16, lineHeight: 23, color: "#10263b" },
  bold: { fontSize: 16, fontWeight: "700", color: "#10263b" },
  quiet: { fontSize: 14, color: "#50647a" },
  h2: { fontSize: 19, fontWeight: "800", color: "#10263b", marginTop: 22, marginBottom: 10 },
  debt: { borderLeftWidth: 8, paddingLeft: 12, marginBottom: 16, gap: 6 },
  row: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
  input: { minHeight: 44, borderWidth: 1, borderColor: "#7c8fa2", borderRadius: 6, backgroundColor: "#fff", paddingHorizontal: 10, fontSize: 16, color: "#10263b", width: "100%" },
  name: { flex: 1, fontWeight: "700" },
  remove: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#7c8fa2", borderRadius: 6, backgroundColor: "#fff" },
  button: { minHeight: 46, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "#7c8fa2", borderRadius: 6, backgroundColor: "#fff" },
  plan: { flexDirection: "row", paddingVertical: 10, borderBottomWidth: 1, borderColor: "#c9d5e0", gap: 12 },
  end: { textAlign: "right" },
  foot: { marginTop: 20 },
});
