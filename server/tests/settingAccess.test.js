import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
    CLES_PUBLIQUES, estCleShein, droitsLecture, droitsEcriture,
    lectureSetting, ecritureSetting,
} from '../middlewares/settingAccess.js';

console.error = () => {};

const mockRes = () => {
    const res = { statusCode: 200, body: null };
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (p) => { res.body = p; return res; };
    return res;
};

describe('settingAccess — contrôle d\'accès aux paramètres, clé par clé', () => {
    describe('lecture', () => {
        it('laisse passer sans session les trois clés lues par la boutique', async () => {
            for (const key of CLES_PUBLIQUES) {
                let appele = false;
                await lectureSetting({ params: { key }, cookies: {}, headers: {} }, mockRes(), () => { appele = true; });
                assert.ok(appele, `${key} doit rester publique`);
            }
        });

        it('exige une session pour les seuils financiers (401 sans token)', async () => {
            for (const key of ['financeApprovalThresholds', 'finance.approval.withdrawal_threshold',
                'finance.approval.wallet_adjust_threshold', 'financeLiberationStatut']) {
                const res = mockRes();
                let appele = false;
                await lectureSetting({ params: { key }, cookies: {}, headers: {} }, res, () => { appele = true; });
                assert.strictEqual(appele, false, `${key} ne doit plus être public`);
                assert.strictEqual(res.statusCode, 401);
            }
        });

        it('exige une session pour les réglages Shein', async () => {
            const res = mockRes();
            let appele = false;
            await lectureSetting({ params: { key: 'sheinExchangeRates' }, cookies: {}, headers: {} }, res, () => { appele = true; });
            assert.strictEqual(appele, false);
            assert.strictEqual(res.statusCode, 401);
        });
    });

    describe('écriture', () => {
        it('rejette une clé qui n\'est pas une chaîne (injection d\'opérateur Mongo)', async () => {
            for (const key of [{ $ne: null }, { $gt: '' }, ['a'], 42, null, undefined, '   ']) {
                const res = mockRes();
                let appele = false;
                await ecritureSetting({ body: { key, value: 1 }, cookies: {}, headers: {} }, res, () => { appele = true; });
                assert.strictEqual(appele, false);
                assert.strictEqual(res.statusCode, 400);
            }
        });

        it('exige une session (401 sans token) même pour une clé valide', async () => {
            const res = mockRes();
            await ecritureSetting({ body: { key: 'return-policy', value: 'x' }, cookies: {}, headers: {} }, res, () => {});
            assert.strictEqual(res.statusCode, 401);
        });
    });

    describe('droits exigés selon la clé', () => {
        it('shein.update ne suffit PAS pour une clé non-Shein (seuils financiers)', () => {
            assert.ok(!droitsEcriture('financeApprovalThresholds').includes('shein.update'));
            assert.ok(!droitsEcriture('finance.approval.withdrawal_threshold').includes('shein.update'));
            assert.ok(!droitsEcriture('paymentMethodsEnabled').includes('shein.update'));
            assert.deepStrictEqual(droitsEcriture('financeApprovalThresholds'), ['admin.configure']);
        });

        it('shein.update suffit pour les clés Shein', () => {
            for (const k of ['sheinExchangeRates', 'sheinHoraires', 'sheinMessageBienvenue',
                'sheinMessagesStatut', 'sheinReponsesRapides']) {
                assert.ok(estCleShein(k));
                assert.ok(droitsEcriture(k).includes('shein.update'));
                assert.ok(droitsEcriture(k).includes('admin.configure'));
            }
        });

        it('la lecture d\'une clé non-Shein exige admin.configure seul', () => {
            assert.deepStrictEqual(droitsLecture('financeLiberationStatut'), ['admin.configure']);
        });

        it('« colisSheinActif » est publique mais n\'est PAS une clé Shein au sens des droits', () => {
            // Préfixe « colis », pas « shein » : l'écriture reste admin.configure.
            assert.strictEqual(estCleShein('colisSheinActif'), false);
            assert.deepStrictEqual(droitsEcriture('colisSheinActif'), ['admin.configure']);
        });
    });
});