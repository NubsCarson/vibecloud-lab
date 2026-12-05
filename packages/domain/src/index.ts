import {
  markup,
  markupPercent,
  price,
  type Meter,
} from "../../../gen/billing__prices.ts";

export type BillingMeter = Meter;

export interface PricedChargeLine {
  readonly meter: BillingMeter;
  readonly providerCents: number;
  readonly markupCents: number;
  readonly totalCents: number;
  readonly markupPercent: number;
}

export function priceProviderCharge(
  providerCents: number,
  meter: BillingMeter = "Building",
): PricedChargeLine {
  const safeCost = Math.max(0, Math.trunc(providerCents));
  return {
    meter,
    providerCents: meter === "OwnInference" ? 0 : safeCost,
    markupCents: markup(safeCost, meter),
    totalCents: price(safeCost, meter),
    markupPercent,
  };
}
