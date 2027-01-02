export type PaymentMethod = 'COD' | 'CK';

export interface WaybillSuggestionInput {
  paymentMethod: PaymentMethod;
  totalAmount: number;
  actualShippingFee: number;
  currentCodAmount?: number;
  currentCkAmount?: number;
}

export interface WaybillSuggestion {
  /** Tiền hàng + phí VC thực tế */
  grandTotal: number;
  /** Tổng COD gợi ý cho đơn COD */
  suggestedCod: number;
  /** Tổng CK hiện tại của đơn CK (không tự ghi đè) */
  currentCk: number;
  /** Tổng CK gợi ý (tiền hàng + phí VC thực tế) */
  suggestedCk: number;
}

export function getWaybillSuggestion(input: WaybillSuggestionInput): WaybillSuggestion {
  const totalAmount = Math.max(0, Math.trunc(input.totalAmount || 0));
  const actualShippingFee = Math.max(0, Math.trunc(input.actualShippingFee || 0));
  const grandTotal = totalAmount + actualShippingFee;
  return {
    grandTotal,
    suggestedCod: grandTotal,
    currentCk: Math.max(0, Math.trunc(input.currentCkAmount ?? 0)),
    suggestedCk: grandTotal,
  };
}

export function validatePaymentAmounts(
  paymentMethod: PaymentMethod,
  codAmount: number,
  ckAmount: number
): string | null {
  if (!Number.isInteger(codAmount) || codAmount < 0) {
    return 'Tổng COD phải là số nguyên không âm';
  }
  if (!Number.isInteger(ckAmount) || ckAmount < 0) {
    return 'Tổng CK phải là số nguyên không âm';
  }
  if (paymentMethod === 'COD') {
    if (ckAmount !== 0) {
      return 'Đơn COD phải có Tổng CK bằng 0';
    }
    if (codAmount <= 0) {
      return 'Đơn COD phải có Tổng COD lớn hơn 0';
    }
    return null;
  }
  if (codAmount !== 0) {
    return 'Đơn CK phải có Tổng COD bằng 0';
  }
  if (ckAmount <= 0) {
    return 'Đơn CK phải có Tổng CK lớn hơn 0';
  }
  return null;
}
