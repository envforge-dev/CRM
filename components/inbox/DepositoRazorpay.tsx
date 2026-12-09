"use client";

import { useRef, useState } from "react";
import { randomId } from "@/lib/random-id";
import { apiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

export function DepositoRazorpay({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const request = useRef<{ key: string; paise: number } | null>(null);

  async function create() {
    if (busy || link) return;
    const entered = amount.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(entered)) {
      setError("Enter an amount in rupees, with up to two decimal places.");
      return;
    }
    const paise = Math.round(Number(entered) * 100);
    if (!Number.isSafeInteger(paise) || paise <= 0 || paise > 100_000_000) {
      setError("Enter an amount from ₹0.01 to ₹10,00,000.");
      return;
    }
    if (!request.current || request.current.paise !== paise) request.current = { key: randomId(), paise };
    setBusy(true);
    setError(null);
    try {
      const { data } = await apiClient.post<{ data: { payment_url: string; status: string } }>(
        `/api/v1/conversations/${id}/pagamentos`,
        { provedor: "razorpay", moeda: "INR", valor_cents: paise },
        { idempotencyKey: request.current.key, timeoutMs: 30_000 },
      );
      if (data.status === "paid") setError("This deposit has already been paid.");
      else setLink(data.payment_url);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not create the deposit link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>Deposit link</Button>
      <DialogContent>
        <DialogHeader><DialogTitle>Collect a booking deposit</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void create(); }}>
          <Label htmlFor="deposit-amount">Deposit amount (₹)</Label>
          <Input id="deposit-amount" inputMode="decimal" value={amount} disabled={busy || !!link}
            onChange={(event) => setAmount(event.target.value)} />
          <p className="text-sm text-muted-foreground">
            Share the Razorpay link with the customer. The receipt is confirmed when Razorpay reports payment.
          </p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {link ? (
            <div className="space-y-2">
              <Label htmlFor="deposit-link">Payment link</Label>
              <Input id="deposit-link" value={link} readOnly onFocus={(event) => event.currentTarget.select()} />
              <a href={link} target="_blank" rel="noreferrer" className="text-sm underline">Open payment page</a>
            </div>
          ) : (
            <Button type="submit" disabled={busy}>{busy ? "Creating link…" : "Create deposit link"}</Button>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
