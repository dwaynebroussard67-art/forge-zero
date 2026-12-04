import type { DeliveryProvider, DeliveryState } from '../src/lib/autopilot.ts';
import type { TrackingInfo } from '../src/lib/lifecycle.ts';

/**
 * Automatic delivery confirmation via AfterShip (https://aftership.com).
 * Why AfterShip: one API for every carrier (UPS/FedEx/USPS/DHL/OnTrac/...),
 * free tier covers low volume, and its status is carrier-sourced — which is
 * what the lifecycle rules require ("delivery confirmed by carrier tracking").
 *
 * Account needed: an AfterShip account + API key (AFTERSHIP_API_KEY).
 * Alternative: 17track (also multi-carrier, free tier) — same interface,
 * swap the provider class.
 *
 * Hard rule (from the DeliveryProvider contract): this NEVER guesses
 * "delivered". Unknown / unregistered tracking returns 'unknown'.
 */

const CARRIER_CODES: Record<string, string> = {
  ups: 'ups',
  fedex: 'fedex',
  usps: 'usps',
  'us postal': 'usps',
  dhl: 'dhl',
  ontrac: 'ontrac',
  'on trac': 'ontrac',
  laserShip: 'lasership',
  'laser ship': 'lasership',
  amazon: 'amazon-logistics',
  'amazon logistics': 'amazon-logistics',
  yunexpress: 'yunexpress',
  yanwen: 'yanwen',
  '4px': '4px',
  chinaPost: 'china-post',
  'china post': 'china-post',
};

export function carrierCode(carrier: string): string {
  const key = carrier.trim().toLowerCase();
  return CARRIER_CODES[key] ?? key.replace(/\s+/g, '-');
}

export function mapAfterShipStatus(status: string | undefined): DeliveryState {
  switch ((status ?? '').trim()) {
    case 'Delivered':
      return 'delivered';
    case 'InTransit':
    case 'OutForDelivery':
    case 'InfoReceived':
      return 'in_transit';
    case 'Exception':
    case 'Failed':
    case 'Expired':
    case 'AvailableForPickup':
      return 'exception';
    default:
      return 'unknown';
  }
}

export class AfterShipDeliveryProvider implements DeliveryProvider {
  private apiKey: string;

  // Field assignment instead of a parameter property: Node's built-in
  // type stripping (npm start) does not support parameter properties.
  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private headers() {
    return {
      'as-api-key': this.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  private async register(carrier: string, number: string): Promise<void> {
    const res = await fetch('https://api.aftership.com/v4/trackings', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ tracking_number: number, slug: carrier }),
    });
    if (!res.ok && res.status !== 409) {
      // 409 = already registered. Anything else is worth logging.
      console.error(`[tracking] AfterShip register failed: HTTP ${res.status} ${await res.text()}`);
    }
  }

  async status(tracking: TrackingInfo): Promise<DeliveryState> {
    const carrier = carrierCode(tracking.carrier);
    const number = tracking.number.trim();
    if (!number) return 'unknown';

    const res = await fetch(
      `https://api.aftership.com/v4/trackings/${carrier}/${encodeURIComponent(number)}`,
      { headers: this.headers() }
    );

    if (res.status === 404) {
      // Not registered with AfterShip yet — register it, then wait for data.
      await this.register(carrier, number);
      return 'unknown';
    }
    if (!res.ok) {
      throw new Error(`AfterShip status check failed: HTTP ${res.status}`);
    }
    const out = (await res.json()) as { data?: { tracking?: { status?: string } } };
    return mapAfterShipStatus(out.data?.tracking?.status);
  }
}

/** No tracking provider configured: delivery can only be confirmed manually. */
export const manualOnlyDelivery: DeliveryProvider = { status: async () => 'unknown' };

export function createDeliveryProvider(): DeliveryProvider {
  const key = process.env.AFTERSHIP_API_KEY?.trim();
  if (key) {
    console.log('Delivery provider: AfterShip (automatic)');
    return new AfterShipDeliveryProvider(key);
  }
  console.log('Delivery provider: manual only (set AFTERSHIP_API_KEY for automatic)');
  return manualOnlyDelivery;
}
