import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { carrierCode, mapAfterShipStatus } from './tracking.ts';

describe('mapAfterShipStatus', () => {
  it('maps Delivered to delivered', () => {
    assert.equal(mapAfterShipStatus('Delivered'), 'delivered');
  });

  it('maps in-transit states to in_transit', () => {
    assert.equal(mapAfterShipStatus('InTransit'), 'in_transit');
    assert.equal(mapAfterShipStatus('OutForDelivery'), 'in_transit');
    assert.equal(mapAfterShipStatus('InfoReceived'), 'in_transit');
  });

  it('maps problem states to exception', () => {
    assert.equal(mapAfterShipStatus('Exception'), 'exception');
    assert.equal(mapAfterShipStatus('Failed'), 'exception');
    assert.equal(mapAfterShipStatus('Expired'), 'exception');
  });

  it('never guesses delivered for unknown or missing status', () => {
    assert.equal(mapAfterShipStatus('Pending'), 'unknown');
    assert.equal(mapAfterShipStatus(undefined), 'unknown');
    assert.equal(mapAfterShipStatus(''), 'unknown');
  });
});

describe('carrierCode', () => {
  it('maps common carrier names to AfterShip slugs', () => {
    assert.equal(carrierCode('UPS'), 'ups');
    assert.equal(carrierCode('FedEx'), 'fedex');
    assert.equal(carrierCode('USPS'), 'usps');
    assert.equal(carrierCode('OnTrac'), 'ontrac');
    assert.equal(carrierCode('Amazon Logistics'), 'amazon-logistics');
  });
});
