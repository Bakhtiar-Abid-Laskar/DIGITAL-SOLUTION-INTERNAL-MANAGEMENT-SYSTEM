"use client";

import React, { useState, useEffect } from "react";
import {
  formatCurrency,
  derivePaymentStatus,
  roundMoney,
  sanitizeNumericDraft,
  generateMoneyReceiptHtml,
} from "@repairshop/shared";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/common/ToastProvider";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Badge } from "@/components/common/Badge";
import { printHtmlViaIframe } from "@/utils/receiptHtml";
import { CreditCard, CheckCircle2, AlertCircle, Printer } from "lucide-react";

const RUPEE = '\u20B9';

interface LastReceiptState {
  receiptCode: string;
  invoiceCode: string;
  paymentAmount: number;
  paymentMethod: string;
  paymentReference: string;
  paymentNotes: string;
  grandTotal: number;
  amountPaidBefore: number;
  balanceDueAfter: number;
  paidAt: string;
}

interface PaymentRecordingBoxProps {
  invoiceId?: string;
  invoiceCode?: string;
  customerName?: string;
  customerContact?: string | null;
  grandTotal: number;
  amountPaid: number;
  paymentMethod?: string;
  status?: string;
  onPaymentRecorded?: (updatedInvoice: any) => void;
  disabled?: boolean;
}

export function PaymentRecordingBox({
  invoiceId,
  invoiceCode,
  customerName,
  customerContact,
  grandTotal,
  amountPaid,
  paymentMethod = "Cash",
  status,
  onPaymentRecorded,
  disabled = false,
}: PaymentRecordingBoxProps) {
  const { showToast } = useToast();
  const [amountInput, setAmountInput] = useState<string>("");
  const [method, setMethod] = useState<string>(paymentMethod || "Cash");
  const [referenceNumber, setReferenceNumber] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<LastReceiptState | null>(null);

  useEffect(() => {
    setMethod(paymentMethod || "Cash");
  }, [paymentMethod]);

  useEffect(() => {
    setValidationError(null);
  }, [invoiceId, amountPaid]);

  const remainingBalance = Math.max(0, roundMoney(Number(grandTotal || 0) - Number(amountPaid || 0)));
  const numAmount = parseFloat(amountInput) || 0;
  const derivedStatus = derivePaymentStatus(amountPaid, grandTotal);
  const balanceAfterThisPayment = Math.max(0, roundMoney(remainingBalance - numAmount));

  const handleAmountChange = (val: string) => {
    const cleaned = sanitizeNumericDraft(val, true);
    setAmountInput(cleaned);
    if (cleaned.trim() === "") {
      setValidationError(null);
      return;
    }
    const parsed = parseFloat(cleaned);
    if (isNaN(parsed) || parsed <= 0) {
      setValidationError("Enter a positive installment amount");
    } else if (roundMoney(parsed) > remainingBalance) {
      setValidationError(`Cannot exceed remaining balance (${formatCurrency(remainingBalance)})`);
    } else {
      setValidationError(null);
    }
  };

  const handleSetRemainingAmount = () => {
    setAmountInput(remainingBalance > 0 ? remainingBalance.toFixed(2) : "");
    setValidationError(null);
  };

  const handleSelectCashShortcut = (amount: number) => {
    const capped = remainingBalance > 0 ? Math.min(amount, remainingBalance) : amount;
    setAmountInput(String(capped));
    setMethod("Cash");
    setValidationError(null);
  };

  const handlePrintLastReceipt = (receipt: LastReceiptState) => {
    const html = generateMoneyReceiptHtml({
      receiptCode: receipt.receiptCode,
      invoiceCode: receipt.invoiceCode,
      customerName: customerName || "Customer",
      customerContact: customerContact || undefined,
      paymentAmount: receipt.paymentAmount,
      paymentMethod: receipt.paymentMethod,
      paymentReference: receipt.paymentReference || undefined,
      paymentNotes: receipt.paymentNotes || undefined,
      grandTotal: receipt.grandTotal,
      amountPaidBefore: receipt.amountPaidBefore,
      balanceDueAfter: receipt.balanceDueAfter,
      paidAt: receipt.paidAt,
    });
    printHtmlViaIframe(html);
  };

  const handleRecordPayment = async () => {
    const parsed = roundMoney(parseFloat(amountInput));
    if (isNaN(parsed) || parsed <= 0) {
      setValidationError("Enter a positive installment amount");
      return;
    }
    if (parsed > remainingBalance) {
      const msg = `Cannot exceed remaining balance (${formatCurrency(remainingBalance)})`;
      setValidationError(msg);
      showToast(msg, "error");
      return;
    }
    if (!invoiceId) {
      showToast("Please save the bill/invoice first before recording payments", "error");
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.rpc("record_installment_payment", {
        p_invoice_id: invoiceId,
        p_cash_amount: parsed,
        p_payment_method: method,
        p_reference_number: referenceNumber.trim() || null,
        p_notes: notes.trim() || null,
      });

      if (error) throw new Error(error.message);

      const receiptCode = data?.receipt_code || data?.receipt_number || "";
      const newBalance = Number(data?.balance_due ?? Math.max(0, remainingBalance - parsed));

      setLastReceipt({
        receiptCode,
        invoiceCode: data?.invoice_code || invoiceCode || "",
        paymentAmount: parsed,
        paymentMethod: data?.payment_method || method,
        paymentReference: referenceNumber.trim(),
        paymentNotes: notes.trim(),
        grandTotal: Number(data?.grand_total ?? grandTotal),
        amountPaidBefore: Number(data?.amount_paid_before ?? amountPaid),
        balanceDueAfter: newBalance,
        paidAt: data?.created_at || data?.paid_at || new Date().toISOString(),
      });

      setAmountInput("");
      setReferenceNumber("");
      setNotes("");

      const msg =
        newBalance <= 0
          ? `Payment recorded${receiptCode ? ` (${receiptCode})` : ""}: Invoice is now fully Paid`
          : `Installment of ${formatCurrency(parsed)} recorded${receiptCode ? ` (${receiptCode})` : ""}`;

      showToast(msg, "success");

      if (onPaymentRecorded) {
        onPaymentRecorded(data);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to record payment", "error");
    } finally {
      setLoading(false);
    }
  };

  const isFullPaid =
    (derivedStatus === "paid" || status === "paid" || remainingBalance <= 0) && grandTotal > 0;
  const isInvalid =
    Boolean(validationError) ||
    amountInput.trim() === "" ||
    numAmount <= 0 ||
    roundMoney(numAmount) > remainingBalance;

  return (
    <div className="space-y-4 p-4 rounded-xl bg-admin-bg-subtle border border-admin-border text-admin-text-primary">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CreditCard size={18} className="text-admin-accent" />
          <h4 className="text-sm font-semibold">Payment Details</h4>
        </div>
        <Badge
          variant={
            isFullPaid ? "success" : derivedStatus === "partial" ? "warning" : "danger"
          }
          className="uppercase tracking-wider text-[10px] font-bold"
        >
          {isFullPaid ? "PAID" : derivedStatus.toUpperCase()}
        </Badge>
      </div>

      {/* Total Bill & Balance Summary */}
      <div className="p-3 rounded-lg bg-admin-bg-surface border border-admin-border space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-admin-text-secondary uppercase tracking-wider">
            Total Bill Amount
          </span>
          <span className="text-base font-bold text-admin-text-primary tabular-nums">
            {formatCurrency(grandTotal)}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs text-admin-text-secondary">
          <span>Already Paid</span>
          <span className="font-semibold text-admin-success tabular-nums">
            {formatCurrency(amountPaid)}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs pt-1 border-t border-admin-border">
          <span className="font-semibold text-admin-text-primary">Balance Due</span>
          <span
            className={`font-bold tabular-nums ${
              remainingBalance > 0 ? "text-admin-urgent-fg" : "text-admin-success"
            }`}
          >
            {formatCurrency(remainingBalance)}
          </span>
        </div>
      </div>

      {isFullPaid ? (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-700">Invoice Fully Settled</p>
              <p className="text-[11px] text-admin-text-secondary truncate">
                Paid {formatCurrency(amountPaid || grandTotal)} via {paymentMethod || method}
              </p>
            </div>
          </div>
          <Badge variant="success" className="uppercase text-[10px] font-bold shrink-0">
            PAID
          </Badge>
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-admin-text-secondary">
                This Installment Amount ({RUPEE})
              </label>
              {remainingBalance > 0 && (
                <button
                  type="button"
                  onClick={handleSetRemainingAmount}
                  disabled={disabled || loading}
                  className="text-xs font-semibold text-admin-accent-text hover:underline focus:outline-none cursor-pointer"
                >
                  Pay Remaining ({formatCurrency(remainingBalance)})
                </button>
              )}
            </div>
            <Input
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => handleAmountChange(e.target.value)}
              disabled={disabled || loading}
              placeholder={remainingBalance > 0 ? remainingBalance.toFixed(2) : "0.00"}
              className={`w-full font-semibold text-base tabular-nums ${
                validationError ? "border-admin-urgent-fg focus:ring-admin-urgent-fg" : ""
              }`}
            />
            {validationError && (
              <div className="flex items-center gap-1.5 text-xs text-admin-urgent-fg pt-1">
                <AlertCircle size={14} className="shrink-0" />
                <span>{validationError}</span>
              </div>
            )}
          </div>

          <div className="space-y-1.5 pt-0.5">
            <span className="text-[11px] font-semibold text-admin-text-muted uppercase tracking-wider">
              Quick Amount
            </span>
            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              <button
                type="button"
                onClick={handleSetRemainingAmount}
                disabled={disabled || loading}
                className={`shrink-0 px-2.5 py-1 text-xs rounded-md font-semibold border transition-colors cursor-pointer ${
                  roundMoney(numAmount) === remainingBalance && remainingBalance > 0
                    ? "bg-admin-accent-dim text-admin-accent-text border-admin-accent/30"
                    : "bg-admin-bg-surface text-admin-text-secondary border-admin-border hover:text-admin-text-primary"
                }`}
              >
                Full Due
              </button>
              {[500, 1000, 2000].map((denomination) => (
                <button
                  key={denomination}
                  type="button"
                  onClick={() => handleSelectCashShortcut(denomination)}
                  disabled={disabled || loading || remainingBalance <= 0}
                  className="shrink-0 px-2.5 py-1 text-xs rounded-md font-semibold border transition-colors bg-admin-bg-surface text-admin-text-secondary border-admin-border hover:text-admin-text-primary disabled:opacity-50 cursor-pointer"
                >
                  {RUPEE}
                  {Math.min(denomination, remainingBalance)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-admin-text-secondary">
                Payment Method
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                disabled={disabled || loading}
                className="w-full h-10 px-3 rounded-lg bg-admin-bg-surface border border-admin-border text-sm text-admin-text-primary font-medium focus:outline-none focus:ring-2 focus:ring-admin-accent"
              >
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-admin-text-secondary">
                Reference # (Optional)
              </label>
              <Input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                disabled={disabled || loading}
                placeholder="UPI / Card / UTR ref"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-admin-text-secondary">
              Payment Notes (Optional)
            </label>
            <Input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={disabled || loading}
              placeholder="e.g. 2nd installment, received by desk"
            />
          </div>

          <div className="space-y-1.5 bg-admin-bg-surface p-2.5 rounded-lg border border-admin-border text-xs">
            <div className="flex justify-between items-center text-admin-text-secondary">
              <span>Balance After This Payment:</span>
              <span
                className={`font-bold tabular-nums ${
                  balanceAfterThisPayment > 0 ? "text-admin-urgent-fg" : "text-admin-success"
                }`}
              >
                {formatCurrency(balanceAfterThisPayment)}
              </span>
            </div>
          </div>

          <Button
            type="button"
            onClick={handleRecordPayment}
            isLoading={loading}
            disabled={disabled || loading || isInvalid || !invoiceId}
            variant="primary"
            leftIcon={<CheckCircle2 size={16} />}
            className="w-full justify-center h-10 font-semibold"
          >
            {numAmount > 0 ? `Record ${formatCurrency(numAmount)} Installment` : "Record Installment"}
          </Button>
        </>
      )}

      {lastReceipt && (
        <Button
          type="button"
          variant="outline"
          onClick={() => handlePrintLastReceipt(lastReceipt)}
          leftIcon={<Printer size={15} />}
          className="w-full justify-center text-xs"
        >
          Print Money Receipt ({lastReceipt.receiptCode || "Latest"})
        </Button>
      )}

      {!invoiceId && (
        <p className="text-[11px] text-center text-admin-text-muted">
          Save billing statement first to enable payment recording.
        </p>
      )}
    </div>
  );
}
