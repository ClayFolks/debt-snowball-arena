// Made by Farbod Yekta.
export type PlanId = "avalanche" | "snowball" | "cashflow" | "custom" | "minimum";
export interface DebtInput { name: string; balance: number | string; apr: number | string; min: number | string }
export interface Clean { debts: { name: string; balance: number; aprBps: number; min: number }[]; extra: number; lumps: Record<number, number> }
export interface Run { plan: PlanId; done: boolean; months: number; interest: number; paid: number; order: number[]; cleared: (number | null)[]; firstWin: number | null }
export const PLANS: { id: PlanId; label: string; rule: string }[];
export function normalize(input: { debts: DebtInput[]; extra: number | string }): Clean;
export function simulate(clean: Clean, plan: PlanId): Run;
export function verdict(avalanche: Run, snowball: Run): { winner: "avalanche" | "snowball" | "tie" | null; saved: number; months: number; headStart: number };
export function calendar(start: string, month: number): [number, number];
