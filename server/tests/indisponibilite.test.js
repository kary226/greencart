import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerRemboursements } from '../services/indisponibiliteService.js';

const art = (prix, etat = 'pending', extra = {}) => ({ priceAtOrder: prix, quantity: 1, availabilityStatus: etat, ...extra });

test('rend le prix payé, sans 2 %', () => {
    const b = art(5000, 'unavailable');
    const r = calculerRemboursements({ items: [art(10000), b], deliveryPrice: 1500 }, [b]);
    assert.equal(r.montant, 5000);
    assert.equal(r.toutIndisponible, false);
});

test('déduit la part de la remise', () => {
    const b = art(5000, 'unavailable');
    const r = calculerRemboursements({ items: [art(10000), b], discountAmount: 1500, deliveryPrice: 1500 }, [b]);
    assert.equal(r.montant, 4500);
});

test('coupon boutique : aucune déduction sur une autre boutique', () => {
    const b = art(5000, 'unavailable', { boutiqueId: 'B' });
    const order = { items: [art(10000, 'pending', { boutiqueId: 'A' }), b], discountAmount: 1000 };
    assert.equal(calculerRemboursements(order, [b], { boutiqueId: 'A', eligibleProducts: [] }).montant, 5000);
});

test('tout indisponible en deux fois : total payé, livraison comprise', () => {
    const a = art(10000, 'unavailable');
    const b = art(5000);
    const order = { items: [a, b], discountAmount: 1500, deliveryPrice: 1500, refundDue: 0 };
    const premier = calculerRemboursements(order, [a]).montant;
    order.refundDue = premier;
    b.availabilityStatus = 'unavailable';
    const second = calculerRemboursements(order, [b]).montant;
    assert.equal(premier + second, 15000);
});