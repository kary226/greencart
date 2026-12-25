import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculerRemboursements, separerQuantiteManquante, stockSuffisant } from '../services/indisponibiliteService.js';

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

test('2 sur 3 : la ligne est coupée et seule la 3e unité est rendue', () => {
    const a = { _id: 'a', priceAtOrder: 1000, quantity: 3, availabilityStatus: 'pending' };
    const order = { items: [a], deliveryPrice: 500 };
    const manquant = separerQuantiteManquante(order, a, 2);
    assert.equal(a.quantity, 2);
    assert.equal(manquant.quantity, 1);
    assert.equal(manquant._id, undefined);
    manquant.availabilityStatus = 'unavailable';
    const r = calculerRemboursements(order, [manquant]);
    assert.equal(r.montant, 1000);
    assert.equal(r.toutIndisponible, false);
});

test('quantité hors limites : rien n’est coupé', () => {
    const a = { quantity: 3, availabilityStatus: 'pending' };
    for (const q of [0, 3, 4, 1.5, -1]) assert.equal(separerQuantiteManquante({ items: [a] }, a, q), null);
});

test('stock : refuse le dépassement, sans bloquer un stock non suivi', () => {
    assert.equal(stockSuffisant({ stock: 2 }, null, null, 3), false);
    assert.equal(stockSuffisant({ stock: 2 }, null, null, 2), true);
    assert.equal(stockSuffisant({ stock: 0, inStock: true }, null, null, 3), true);
    assert.equal(stockSuffisant({ stock: 0, inStock: false }, null, null, 1), false);
    const variantes = { variants: [{ size: 'M', color: null, stock: 0 }, { size: 'L', color: null, stock: 4 }] };
    assert.equal(stockSuffisant(variantes, null, 'M', 1), false);
    assert.equal(stockSuffisant(variantes, null, 'L', 4), true);
});