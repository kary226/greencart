import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { demarrerFauxAirtable } from './helpers/fauxAirtable.js';
import { configurerAirtable, checklistManuelle, libelleType } from '../services/airtableConfiguration.js';
import { TABLES, planifierColonnes, definitionColonne, optionsCreation } from '../services/airtableSchema.js';

let fake;
const ids = { produits: 'tblP', variantes: 'tblV', ventes: undefined };

beforeEach(async () => {
    fake = await demarrerFauxAirtable({
        tables: {
            tblP: { nom: 'Produits', colonnes: ['Nom', 'Code produit', 'ID Ramci', 'Dernière synchro'] },
            tblV: { nom: 'Variantes', colonnes: TABLES.variantes.colonnes.map((c) => c.nom) },
        },
    });
});
afterEach(() => fake.arreter());

const lancer = (extra = {}) => configurerAirtable({
    token: 'pat', baseId: fake.baseId, tableIds: ids, apiUrl: fake.url, pauseMs: 0, ...extra,
});
const entree = (r, cle) => r.tables.find((t) => t.cle === cle);

describe('airtableSetup', () => {
    it('essai à blanc : liste ce qui manque et n\'écrit RIEN', async () => {
        const r = await lancer();
        const p = entree(r, 'produits');
        assert.ok(p.manquantes.includes('Statut'));
        assert.ok(p.manquantes.includes('Date d\'ajout'));
        assert.ok(!p.manquantes.includes('Nom'));
        assert.strictEqual(p.creees.length, 0);
        assert.strictEqual(fake.requetes.filter((q) => q.methode === 'POST').length, 0, 'aucune écriture');
        assert.match(entree(r, 'ventes').note, /à créer/);
    });

    it('--appliquer crée les colonnes manquantes, avec le bon type et les bonnes options', async () => {
        const r = await lancer({ appliquer: true });
        const p = entree(r, 'produits');
        assert.strictEqual(p.manquantes.length, 0);
        assert.ok(p.creees.length > 20);

        const champs = new Map(fake.meta('tblP').fields.map((f) => [f.name, f]));
        assert.strictEqual(champs.get('Statut').type, 'singleSelect');
        assert.deepStrictEqual(champs.get('Statut').options.choices.map((c) => c.name), ['Actif', 'Rupture de stock', 'Archivé']);
        assert.strictEqual(champs.get('Archivé').type, 'checkbox');
        assert.deepStrictEqual(champs.get('Archivé').options, { icon: 'check', color: 'greenBright' });
        assert.strictEqual(champs.get("Date d'ajout").type, 'date');
        assert.strictEqual(champs.get('Prix de vente').options.precision, 0);
        assert.strictEqual(champs.get('Dernière modification').options.timeZone, 'utc');
    });

    it('ne touche jamais aux colonnes existantes et est idempotent', async () => {
        await lancer({ appliquer: true });
        const avant = JSON.stringify(fake.meta('tblP'));
        const posts = fake.requetes.filter((q) => q.methode === 'POST').length;
        const r = await lancer({ appliquer: true });
        assert.strictEqual(entree(r, 'produits').creees.length, 0);
        assert.strictEqual(JSON.stringify(fake.meta('tblP')), avant);
        // seule la table Ventes (jamais configurée) peut encore être créée : une seule fois par passage
        assert.ok(fake.requetes.filter((q) => q.methode === 'POST').length - posts <= 1);
    });

    it('crée la table « Ventes mensuelles » avec toutes ses colonnes et donne son identifiant', async () => {
        const r = await lancer({ appliquer: true });
        assert.ok(r.tableVentesCreee?.id);
        const table = fake.meta(r.tableVentesCreee.id);
        assert.strictEqual(table.name, 'Ventes mensuelles');
        assert.strictEqual(table.fields[0].name, 'ID Mois-Produit', 'la clé est le champ principal');
        assert.strictEqual(table.fields.length, TABLES.ventes.colonnes.length);
    });

    it('une table déjà configurée n\'est pas recréée', async () => {
        const premiere = await lancer({ appliquer: true });
        const idVentes = premiere.tableVentesCreee.id;
        const r = await lancer({ appliquer: true, tableIds: { ...ids, ventes: idVentes } });
        assert.strictEqual(r.tableVentesCreee, null);
        assert.strictEqual(entree(r, 'ventes').manquantes.length, 0);
    });

    it('jeton sans droit sur la structure : erreur identifiable', async () => {
        fake.reglages.refuserMeta = true;
        await assert.rejects(() => lancer(), (e) => e.code === 'META_NON_AUTORISEE' && /schema\.bases:read/.test(e.message));
    });

    it('droit d\'écriture manquant : on le dit, et on cesse d\'insister colonne par colonne', async () => {
        fake.reglages.refuserEcritureMeta = true; // la lecture passe, pas l'écriture
        const r = await lancer({ appliquer: true });
        const p = entree(r, 'produits');
        assert.strictEqual(p.creees.length, 0);
        assert.ok(p.manquantes.length > 20, 'rien n\'a été créé, tout reste à faire');
        assert.match(p.echecs[0].message, /schema\.bases:write/);
        assert.strictEqual(p.echecs.length, 1, 'une seule tentative, pas 30 refus d\'affilée');
        assert.strictEqual(fake.requetes.filter((q) => q.methode === 'POST' && q.chemin.endsWith('/fields')).length, 1);
    });

    it('signale une colonne calculée : la synchro ne pourrait pas y écrire', async () => {
        await fake.arreter();
        fake = await demarrerFauxAirtable({
            tables: {
                tblP: { nom: 'Produits', colonnes: ['Nom', 'ID Ramci', 'Statut'], types: { Statut: 'formula' } },
            },
        });
        const r = await configurerAirtable({ token: 'pat', baseId: fake.baseId, tableIds: { produits: 'tblP' }, apiUrl: fake.url, pauseMs: 0 });
        assert.deepStrictEqual(entree(r, 'produits').incompatibles, [{ nom: 'Statut', type: 'formula' }]);
    });

    it('table introuvable ou non configurée : message clair, sans planter', async () => {
        const r = await lancer({ tableIds: { produits: 'tblINCONNUE' } });
        assert.match(entree(r, 'produits').note, /introuvable/);
        assert.match(entree(r, 'variantes').note, /non configurée/);
    });
});

describe('airtableSchema', () => {
    it('planifierColonnes : manquantes, présentes, incompatibles', () => {
        const meta = { fields: [{ name: 'Nom', type: 'singleLineText' }, { name: 'Statut', type: 'formula' }] };
        const plan = planifierColonnes(meta, { colonnes: [{ nom: 'Nom' }, { nom: 'Statut' }, { nom: 'Autre' }] });
        assert.deepStrictEqual(plan.manquantes.map((c) => c.nom), ['Autre']);
        assert.strictEqual(plan.presentes, 2);
        assert.deepStrictEqual(plan.incompatibles, [{ nom: 'Statut', type: 'formula' }]);
    });

    it('chaque type de colonne a ses options de création', () => {
        assert.deepStrictEqual(optionsCreation({ type: 'number', precision: 2 }), { precision: 2 });
        assert.ok(optionsCreation({ type: 'checkbox' }).icon);
        assert.deepStrictEqual(optionsCreation({ type: 'date' }), { dateFormat: { name: 'iso' } });
        assert.strictEqual(optionsCreation({ type: 'singleLineText' }), undefined);
        assert.deepStrictEqual(definitionColonne({ nom: 'X', type: 'singleLineText' }), { name: 'X', type: 'singleLineText' });
    });

    it('aucun nom de colonne en double dans une table', () => {
        for (const spec of Object.values(TABLES)) {
            const noms = spec.colonnes.map((c) => c.nom);
            assert.strictEqual(new Set(noms).size, noms.length, `${spec.libelle} : colonne en double`);
        }
    });

    it('la liste à créer à la main est lisible', () => {
        const liste = checklistManuelle('produits');
        assert.ok(liste.find((c) => c.nom === 'Statut').type.includes('Actif'));
        assert.strictEqual(libelleType({ type: 'checkbox' }), 'Case à cocher');
    });
});