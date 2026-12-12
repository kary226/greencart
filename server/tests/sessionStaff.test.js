import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'secret-de-test';

import StaffUser from '../models/StaffUser.js';
import { TYPE_STAFF } from '../utils/jwtTypes.js';
import {
    signerTokenStaff, tokenStaffRevoque,
} from '../utils/sessionStaff.js';
import authStaff from '../middlewares/authStaff.js';
import attachStaffOptionnel from '../middlewares/attachStaffOptionnel.js';
import authActeur from '../middlewares/authActeur.js';
import { staffLogout, revokeStaffSessions } from '../controllers/staffController.js';

console.error = () => {};

const ID = '64b7f0c2a1b2c3d4e5f60718';

const mockRes = () => {
    const res = { statusCode: 200, body: null, cleared: [] };
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (p) => { res.body = p; return res; };
    res.set = () => res;
    res.clearCookie = (n) => { res.cleared.push(n); return res; };
    return res;
};

// Remplace StaffUser.findById/updateOne par un faux « compte » en mémoire :
// aucune base requise.
const original = {};
let compte; let incrementations;
before(() => {
    original.findById = StaffUser.findById;
    original.updateOne = StaffUser.updateOne;
    StaffUser.findById = () => ({ select: async () => compte });
    StaffUser.updateOne = async (_f, update) => {
        incrementations += update.$inc.tokenVersion;
        compte.tokenVersion = (compte.tokenVersion ?? 0) + update.$inc.tokenVersion;
    };
});
after(() => {
    StaffUser.findById = original.findById;
    StaffUser.updateOne = original.updateOne;
});
const nouveauCompte = (extra = {}) => {
    incrementations = 0;
    compte = { _id: ID, statut: 'actif', role: 'commercant', tokenVersion: 0, ...extra };
};
const reqAvecToken = (token) => ({ cookies: { staffToken: token }, headers: {} });

describe('tokenStaffRevoque / signerTokenStaff', () => {
    it('le token embarque la version du compteur du compte', () => {
        const d = jwt.verify(signerTokenStaff({ _id: ID, tokenVersion: 3 }), process.env.JWT_SECRET);
        assert.strictEqual(d.tv, 3);
        assert.strictEqual(d.typ, TYPE_STAFF);
    });
    it('un compte sans compteur donne tv = 0', () => {
        const d = jwt.verify(signerTokenStaff({ _id: ID }), process.env.JWT_SECRET);
        assert.strictEqual(d.tv, 0);
    });
    it('même version : non révoqué', () => {
        assert.strictEqual(tokenStaffRevoque({ tv: 2 }, { tokenVersion: 2 }), false);
    });
    it('compteur avancé : révoqué', () => {
        assert.strictEqual(tokenStaffRevoque({ tv: 2 }, { tokenVersion: 3 }), true);
    });
    it('COMPATIBILITÉ : ancien token sans tv + compte sans compteur = valide', () => {
        assert.strictEqual(tokenStaffRevoque({}, {}), false);
        assert.strictEqual(tokenStaffRevoque({ id: ID }, { tokenVersion: 0 }), false);
    });
    it('ancien token sans tv + compte déjà révoqué = refusé', () => {
        assert.strictEqual(tokenStaffRevoque({}, { tokenVersion: 1 }), true);
    });
});

describe('authStaff — refuse un token révoqué', () => {
    it('401 « Session révoquée » quand le compteur a avancé', async () => {
        nouveauCompte({ tokenVersion: 1 });
        const token = signerTokenStaff({ _id: ID, tokenVersion: 0 }); // émis avant
        const res = mockRes();
        let suite = false;
        await authStaff(reqAvecToken(token), res, () => { suite = true; });
        assert.strictEqual(suite, false);
        assert.strictEqual(res.statusCode, 401);
        assert.match(res.body.message, /révoquée/i);
    });
    it('un token à jour passe l\'étape de révocation (ici arrêté plus loin par le statut)', async () => {
        nouveauCompte({ tokenVersion: 2, statut: 'suspendu' });
        const token = signerTokenStaff({ _id: ID, tokenVersion: 2 });
        const res = mockRes();
        await authStaff(reqAvecToken(token), res, () => {});
        // 403 « suspendu » = la révocation n'a PAS bloqué, le statut oui.
        assert.strictEqual(res.statusCode, 403);
    });
});

describe('attachStaffOptionnel — n\'attache pas un token révoqué', () => {
    it('token à jour : le staff est attaché', async () => {
        nouveauCompte({ tokenVersion: 1 });
        const req = reqAvecToken(signerTokenStaff({ _id: ID, tokenVersion: 1 }));
        await attachStaffOptionnel(req, mockRes(), () => {});
        assert.ok(req.staffUser);
    });
    it('token révoqué : traité comme un visiteur', async () => {
        nouveauCompte({ tokenVersion: 1 });
        const req = reqAvecToken(signerTokenStaff({ _id: ID, tokenVersion: 0 }));
        await attachStaffOptionnel(req, mockRes(), () => {});
        assert.strictEqual(req.staffUser, undefined);
    });
});

describe('authActeur — le pont ne rouvre pas la porte', () => {
    it('token révoqué : refusé (erreur d\'authentification)', async () => {
        nouveauCompte({ tokenVersion: 1 });
        const req = reqAvecToken(signerTokenStaff({ _id: ID, tokenVersion: 0 }));
        let erreur = null; let ok = false;
        await authActeur(req, mockRes(), (e) => { if (e) erreur = e; else ok = true; });
        assert.strictEqual(ok, false);
        assert.ok(erreur, 'une erreur d\'authentification est attendue');
        assert.strictEqual(req.staffUser, undefined);
    });
    it('token à jour : accepté', async () => {
        nouveauCompte({ tokenVersion: 1, nom: 'X', email: 'x@y.z' });
        const req = reqAvecToken(signerTokenStaff({ _id: ID, tokenVersion: 1 }));
        let ok = false;
        await authActeur(req, mockRes(), (e) => { if (!e) ok = true; });
        assert.ok(ok);
    });
});

describe('staffLogout — révoque côté serveur', () => {
    it('déconnexion avec un token valide : le compteur avance et le cookie est effacé', async () => {
        nouveauCompte({ tokenVersion: 0 });
        const token = signerTokenStaff({ _id: ID, tokenVersion: 0 });
        const res = mockRes();
        await staffLogout(reqAvecToken(token), res);
        assert.strictEqual(incrementations, 1);
        assert.deepStrictEqual(res.cleared, ['staffToken']);
        // Et la copie du token ne fonctionne plus :
        const res2 = mockRes();
        await authStaff(reqAvecToken(token), res2, () => {});
        assert.strictEqual(res2.statusCode, 401);
    });
    it('rejouer la déconnexion avec le token déjà révoqué n\'incrémente pas à nouveau', async () => {
        nouveauCompte({ tokenVersion: 1 });
        const vieux = signerTokenStaff({ _id: ID, tokenVersion: 0 });
        await staffLogout(reqAvecToken(vieux), mockRes());
        assert.strictEqual(incrementations, 0);
    });
    it('sans token ou avec un token invalide : pas d\'erreur, cookie effacé, rien révoqué', async () => {
        nouveauCompte();
        for (const token of [undefined, 'n-importe-quoi']) {
            const res = mockRes();
            await staffLogout(reqAvecToken(token), res);
            assert.strictEqual(res.statusCode, 200);
            assert.deepStrictEqual(res.cleared, ['staffToken']);
        }
        assert.strictEqual(incrementations, 0);
    });
});

describe('revokeStaffSessions — révocation par un admin', () => {
    it('refuse un identifiant mal formé (400)', async () => {
        nouveauCompte();
        const res = mockRes();
        await revokeStaffSessions({ params: { id: '{"$ne":null}' }, staffUser: { _id: 'a' } }, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(incrementations, 0);
    });
    it('compte introuvable : 404', async () => {
        nouveauCompte();
        compte = null;
        const res = mockRes();
        await revokeStaffSessions({ params: { id: ID }, staffUser: { _id: 'a' } }, res);
        assert.strictEqual(res.statusCode, 404);
    });
    it('révoque le compte visé : le compteur avance et son ancien token est refusé', async () => {
        nouveauCompte({ tokenVersion: 0, email: 'cible@x.y', nom: 'Cible' });
        const token = signerTokenStaff({ _id: ID, tokenVersion: 0 });
        const res = mockRes();
        await revokeStaffSessions({
            params: { id: ID },
            staffUser: { _id: { toString: () => 'admin' }, nom: 'Admin', role: 'super_admin' },
        }, res);
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(incrementations, 1);
        const res2 = mockRes();
        await authStaff(reqAvecToken(token), res2, () => {});
        assert.strictEqual(res2.statusCode, 401);
    });
});