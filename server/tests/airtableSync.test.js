import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { demarrerFauxAirtable } from './helpers/fauxAirtable.js';
import * as sync from '../services/airtableSync.js';
import { TABLES } from '../services/airtableSchema.js';
import { champsLigneMensuelle } from '../services/airtableVentes.js';

process.env.AIRTABLE_PAUSE_MS = '0';
process.env.AIRTABLE_RETRY_MS = '1';
console.error = () => {};
console.log = () => {};

const { _deps } = sync;
const depsOrigine = { ..._deps };

const ID = (n) => String(n).padStart(24, '0');
const produit = (n, extra = {}) => ({
    _id: ID(n), name: `Produit ${n}`, sku: `SKU${n}`, price: 10000, offerPrice: 8000,
    categories: ['Mode'], inStock: true, variants: [], stock: 12, size: null, labelType: 'size',
    origine: 'commercant', boutiqueId: null, purchasePrice: 5000, externalLink: null,
    retourPossible: true, isArchived: false, archivedAt: null, salesCount: 0,
    createdAt: new Date('2024-01-15T10:00:00Z'), updatedAt: new Date('2024-02-01T10:00:00Z'),
    ...extra,
});
const commande = (id, date, status, items) => ({ _id: id, createdAt: new Date(date), status, items });
const article = (n, quantity, priceAtOrder, extra = {}) => ({ product: ID(n), quantity, priceAtOrder, name: `Produit ${n}`, sku: `SKU${n}`, ...extra });

const noms = (t) => TABLES[t].colonnes.map((c) => c.nom);

let fake;
let data;
let reglages;

const demarrer = async ({ sansColonnes = [], valideurs } = {}) => {
    fake = await demarrerFauxAirtable({
        tables: {
            tblP: { nom: 'Produits', cle: 'ID Ramci', colonnes: noms('produits').filter((c) => !sansColonnes.includes(c)), valideurs },
            tblV: { nom: 'Variantes', cle: 'ID Variante', colonnes: noms('variantes') },
            tblM: { nom: 'Ventes mensuelles', cle: 'ID Mois-Produit', colonnes: noms('ventes') },
        },
    });
    process.env.AIRTABLE_API_URL = fake.url;
    process.env.AIRTABLE_TOKEN = 'pat-test';
    process.env.AIRTABLE_BASE_ID = fake.baseId;
    process.env.AIRTABLE_TABLE_ID = 'tblP';
    process.env.AIRTABLE_VARIANTS_TABLE_ID = 'tblV';
    process.env.AIRTABLE_MONTHLY_TABLE_ID = 'tblM';
};

before(() => {
    Object.assign(_deps, {
        produits: async (filtre = {}) => data.produits.filter((p) => !filtre.boutiqueId || String(p.boutiqueId) === String(filtre.boutiqueId)),
        produit: async (id) => data.produits.find((p) => p._id === String(id)) || null,
        produitsParIds: async (ids) => data.produits.filter((p) => ids.includes(p._id)),
        boutiques: async (ids) => data.boutiques.filter((b) => ids.includes(String(b._id))),
        commandes: () => data.commandes,
        enregistrerReglage: async (key, value) => { reglages[key] = value; },
    });
});
after(() => Object.assign(_deps, depsOrigine));

beforeEach(async () => {
    data = { produits: [], boutiques: [], commandes: [] };
    reglages = {};
    sync.reinitialiserColonnesIgnorees();
    await demarrer();
});
afterEach(async () => { await fake.arreter(); });

const ligneProduit = (n) => fake.parCle('tblP', 'ID Ramci', ID(n))[0]?.fields;

describe('types de produits', () => {
    it('chaque type est reconnu et rangé dans les bonnes colonnes', async () => {
        data.produits = [
            produit(1, { size: 'M' }),
            produit(2, { labelType: 'variant', variants: [{ size: 'Pastèque', stock: 3, price: 10000, offerPrice: 8000 }, { size: 'Orange', stock: 0, price: 10000, offerPrice: 8000 }] }),
            produit(3, { variants: [{ color: 'Rouge', size: 'S', stock: 2, price: 10000, offerPrice: 9000 }, { color: 'Bleu', size: 'M', stock: 3, price: 10000, offerPrice: 7000 }] }),
            produit(4, { variants: [{ size: 'S', stock: 4, offerPrice: 8000, price: 10000 }, { size: 'L', stock: 1, offerPrice: 8000, price: 10000 }] }),
            produit(5, { variants: [{ color: 'Vert', stock: 6, offerPrice: 8000, price: 10000 }] }),
        ];
        await sync.resyncAllProducts();

        const p1 = ligneProduit(1);
        assert.strictEqual(p1['Type de produit'], 'Simple');
        assert.strictEqual(p1['Tailles'], 'M');

        const p2 = ligneProduit(2);
        assert.strictEqual(p2['Type de produit'], 'Options');
        assert.strictEqual(p2['Options'], 'Pastèque, Orange');
        assert.strictEqual(p2['Tailles'], '', 'une « variante » n\'est pas une taille');

        const p3 = ligneProduit(3);
        assert.strictEqual(p3['Type de produit'], 'Couleurs × tailles');
        assert.strictEqual(p3['Couleurs'], 'Rouge, Bleu');
        assert.strictEqual(p3['Quantité restante'], 5);
        assert.strictEqual(p3['Nombre de variantes'], 2);
        assert.strictEqual(p3['Prix min'], 7000);
        assert.strictEqual(p3['Prix max'], 9000);

        assert.strictEqual(ligneProduit(4)['Type de produit'], 'Tailles');
        assert.strictEqual(ligneProduit(4)['Tailles'], 'S, L');
        assert.strictEqual(ligneProduit(5)['Type de produit'], 'Couleurs');
    });

    it('la table Variantes reçoit une ligne par couleur × taille, ou une seule pour un produit simple', async () => {
        data.produits = [
            produit(1),
            produit(3, { variants: [{ color: 'Rouge', size: 'S', stock: 2, price: 1, offerPrice: 1 }, { color: 'Bleu', size: 'M', stock: 3, price: 1, offerPrice: 1 }] }),
        ];
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblV').length, 3);
    });

    it('statut, stock faible, valeurs de stock', async () => {
        data.produits = [
            produit(1, { stock: 12 }),
            produit(2, { stock: 3 }),
            produit(3, { stock: 0 }),
            produit(4, { stock: 9, inStock: false }),
        ];
        await sync.resyncAllProducts();
        assert.strictEqual(ligneProduit(1)['Statut'], 'Actif');
        assert.strictEqual(ligneProduit(1)['Stock faible'], false);
        assert.strictEqual(ligneProduit(1)['Valeur du stock (achat)'], 12 * 5000);
        assert.strictEqual(ligneProduit(1)['Valeur du stock (vente)'], 12 * 8000);
        assert.strictEqual(ligneProduit(2)['Stock faible'], true);
        assert.strictEqual(ligneProduit(3)['Statut'], 'Rupture de stock');
        assert.strictEqual(ligneProduit(3)['Stock faible'], false, 'rupture ≠ stock faible');
        assert.strictEqual(ligneProduit(4)['Statut'], 'Rupture de stock');
    });

    it('dates et mois d\'ajout pour regrouper par mois', async () => {
        data.produits = [produit(1, { createdAt: new Date('2024-01-15T10:00:00Z') }), produit(2, { createdAt: new Date('2025-08-03T09:00:00Z') })];
        await sync.resyncAllProducts();
        assert.strictEqual(ligneProduit(1)["Date d'ajout"], '2024-01-15');
        assert.strictEqual(ligneProduit(1)["Mois d'ajout"], '2024-01');
        assert.strictEqual(ligneProduit(1)["Mois d'ajout (libellé)"], 'Janvier 2024');
        assert.strictEqual(ligneProduit(1)["Année d'ajout"], 2024);
        assert.strictEqual(ligneProduit(2)["Mois d'ajout (libellé)"], 'Août 2025');
    });

    it('origine et retour possible', async () => {
        data.produits = [produit(1, { origine: 'plateforme', retourPossible: false }), produit(2, { origine: 'commercant' })];
        await sync.resyncAllProducts();
        assert.strictEqual(ligneProduit(1)['Origine'], 'Plateforme');
        assert.strictEqual(ligneProduit(1)['Retour possible'], false);
        assert.strictEqual(ligneProduit(2)['Origine'], 'Commerçant');
    });
});

describe('produit archivé', () => {
    it('est marqué « Archivé » avec sa date, et redevient « Actif » à la restauration', async () => {
        const p = produit(1, { isArchived: true, archivedAt: new Date('2024-05-10T08:00:00Z'), inStock: false });
        data.produits = [p];
        await sync.syncProductToAirtable(ID(1));
        let l = ligneProduit(1);
        assert.strictEqual(l['Statut'], 'Archivé');
        assert.strictEqual(l['Archivé'], true);
        assert.strictEqual(l["Date d'archivage"], '2024-05-10');

        Object.assign(p, { isArchived: false, archivedAt: null, inStock: true });
        await sync.syncProductToAirtable(ID(1));
        l = ligneProduit(1);
        assert.strictEqual(l['Statut'], 'Actif');
        assert.strictEqual(l['Archivé'], false);
        assert.strictEqual(l["Date d'archivage"], undefined, 'la date est effacée à la restauration');
    });

    it('un produit archivé reste dans Airtable (jamais supprimé) et ses variantes sont marquées', async () => {
        data.produits = [produit(1, { isArchived: true, archivedAt: new Date('2024-05-10'), variants: [{ color: 'Rouge', size: 'S', stock: 1, price: 1, offerPrice: 1 }] })];
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblP').length, 1);
        assert.strictEqual(fake.lignes('tblV')[0].fields['Archivé'], true);
    });

    it('le rapport compte les produits archivés', async () => {
        data.produits = [produit(1), produit(2, { isArchived: true, archivedAt: new Date() })];
        const rapport = await sync.resyncAllProducts();
        assert.strictEqual(rapport.archives, 1);
        assert.strictEqual(rapport.total, 2);
    });
});

describe('suppression et lignes à la main', () => {
    it('une ligne dont le produit n\'existe plus dans Ramci est retirée (hook manqué, suppression en base…)', async () => {
        data.produits = [produit(1)];
        fake.ajouter('tblP', { 'ID Ramci': ID(99), Nom: 'Fantôme' });
        const rapport = await sync.resyncAllProducts();
        assert.strictEqual(fake.parCle('tblP', 'ID Ramci', ID(99)).length, 0);
        assert.strictEqual(fake.lignes('tblP').length, 1);
        assert.strictEqual(rapport.tables.Produits.supprimes, 1);
    });

    it('une ligne ajoutée à la main (sans ID Ramci) n\'est JAMAIS touchée', async () => {
        data.produits = [produit(1)];
        fake.ajouter('tblP', { Nom: 'Note perso', 'Code produit': 'X' });
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblP').filter((r) => r.fields.Nom === 'Note perso').length, 1);
    });

    it('une ligne supprimée à la main dans Airtable est recréée', async () => {
        data.produits = [produit(1), produit(2)];
        await sync.resyncAllProducts();
        fake.retirerLigne('tblP', fake.parCle('tblP', 'ID Ramci', ID(2))[0].id);
        assert.strictEqual(fake.lignes('tblP').length, 1);
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblP').length, 2);
    });

    it('les doublons sont retirés (on garde la ligne la plus ancienne) au lieu de bloquer le produit', async () => {
        data.produits = [produit(1)];
        const ancienne = fake.ajouter('tblP', { 'ID Ramci': ID(1), Nom: 'ancienne' }, '2024-01-01T00:00:00.000Z');
        fake.ajouter('tblP', { 'ID Ramci': ID(1), Nom: 'copie' }, '2024-06-01T00:00:00.000Z');
        const rapport = await sync.resyncAllProducts();
        const lignes = fake.parCle('tblP', 'ID Ramci', ID(1));
        assert.strictEqual(lignes.length, 1);
        assert.strictEqual(lignes[0].id, ancienne.id);
        assert.strictEqual(lignes[0].fields.Nom, 'Produit 1', 'et elle est mise à jour');
        assert.strictEqual(rapport.tables.Produits.doublons, 1);
        assert.strictEqual(rapport.echecs.length, 0);
    });

    it('une synchro à chaud se répare toute seule face à un doublon', async () => {
        data.produits = [produit(1, { name: 'Nom corrigé' })];
        fake.ajouter('tblP', { 'ID Ramci': ID(1), Nom: 'a' }, '2024-01-01T00:00:00.000Z');
        fake.ajouter('tblP', { 'ID Ramci': ID(1), Nom: 'b' }, '2024-02-01T00:00:00.000Z');
        await sync.syncProductToAirtable(ID(1));
        const lignes = fake.parCle('tblP', 'ID Ramci', ID(1));
        assert.strictEqual(lignes.length, 1);
        assert.strictEqual(lignes[0].fields.Nom, 'Nom corrigé');
    });

    it('deleteProductFromAirtable retire le produit, ses doublons ET ses variantes — et rien d\'autre', async () => {
        data.produits = [produit(1), produit(2)];
        await sync.resyncAllProducts();
        fake.ajouter('tblP', { 'ID Ramci': ID(1), Nom: 'doublon' });
        fake.ajouter('tblV', { 'ID Produit': ID(1), 'ID Variante': `${ID(1)}__Rouge__S` });
        await sync.deleteProductFromAirtable(ID(1));
        assert.strictEqual(fake.parCle('tblP', 'ID Ramci', ID(1)).length, 0);
        assert.strictEqual(fake.lignes('tblV').filter((r) => r.fields['ID Produit'] === ID(1)).length, 0);
        assert.strictEqual(fake.parCle('tblP', 'ID Ramci', ID(2)).length, 1);
        assert.ok(fake.lignes('tblV').some((r) => r.fields['ID Produit'] === ID(2)));
    });

    it('plus de 100 lignes obsolètes : lecture paginée et suppression par lots', async () => {
        data.produits = [produit(1)];
        for (let i = 100; i < 230; i += 1) fake.ajouter('tblP', { 'ID Ramci': ID(i) });
        const rapport = await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblP').length, 1);
        assert.strictEqual(rapport.tables.Produits.supprimes, 130);
    });

    it('une resynchro limitée à une boutique ne supprime rien hors de cette boutique', async () => {
        data.produits = [produit(1, { boutiqueId: 'B1' }), produit(2, { boutiqueId: 'B2' })];
        data.boutiques = [{ _id: 'B1', nom: 'Boutique 1' }, { _id: 'B2', nom: 'Boutique 2' }];
        await sync.resyncAllProducts();
        fake.ajouter('tblP', { 'ID Ramci': ID(77), Nom: 'inconnu' });
        data.produits[0].name = 'Renommé';
        await sync.resyncAllProducts('B1');
        assert.strictEqual(fake.parCle('tblP', 'ID Ramci', ID(77)).length, 1, 'on ne sait pas juger hors boutique');
        assert.strictEqual(fake.parCle('tblP', 'ID Ramci', ID(2)).length, 1);
        assert.strictEqual(ligneProduit(1).Nom, 'Renommé');
    });

    it('variantes : une couleur retirée du produit disparaît ; les orphelins seulement en resynchro globale', async () => {
        const p = produit(1, { variants: [{ color: 'Rouge', size: 'S', stock: 1, price: 1, offerPrice: 1 }, { color: 'Bleu', size: 'S', stock: 1, price: 1, offerPrice: 1 }] });
        data.produits = [p];
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblV').length, 2);
        fake.ajouter('tblV', { 'ID Produit': ID(88), 'ID Variante': `${ID(88)}__X__Y` });
        p.variants = [p.variants[0]];
        await sync.resyncAllProducts('B-inexistante');
        assert.ok(fake.lignes('tblV').some((r) => r.fields['ID Produit'] === ID(88)), 'resynchro d\'une boutique : orphelins préservés');
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblV').some((r) => r.fields['ID Produit'] === ID(88)), false);
        assert.strictEqual(fake.lignes('tblV').length, 1);
    });
});

describe('résilience', () => {
    it('une colonne absente d\'Airtable est ignorée et signalée — la synchro continue', async () => {
        await fake.arreter();
        await demarrer({ sansColonnes: ['Statut', 'Vendu net'] });
        data.produits = [produit(1), produit(2)];
        const rapport = await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblP').length, 2);
        assert.strictEqual(ligneProduit(1).Nom, 'Produit 1');
        assert.deepStrictEqual(rapport.champsIgnores, ['Produits › Statut', 'Produits › Vendu net']);
        assert.strictEqual(rapport.echecs.length, 0);
    });

    it('une valeur refusée sur UN produit ne prive pas les autres de leur colonne', async () => {
        await fake.arreter();
        await demarrer({ valideurs: { 'Lien supplémentaire': (v) => /^https?:\/\//.test(v) } });
        data.produits = [
            produit(1, { externalLink: 'pas un lien' }),
            produit(2, { externalLink: 'https://exemple.com/a' }),
            produit(3, { externalLink: 'https://exemple.com/b' }),
        ];
        const rapport = await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblP').length, 3);
        assert.strictEqual(ligneProduit(1)['Lien supplémentaire'], undefined);
        assert.strictEqual(ligneProduit(2)['Lien supplémentaire'], 'https://exemple.com/a');
        assert.strictEqual(ligneProduit(3)['Lien supplémentaire'], 'https://exemple.com/b');
        assert.ok(rapport.avertissements.some((a) => a.includes('Lien supplémentaire') && a.includes(ID(1))));
        assert.strictEqual(rapport.echecs.length, 0);
        assert.ok(!rapport.champsIgnores.includes('Produits › Lien supplémentaire'));
    });

    it('une limite de débit (429) est rattrapée par des reprises', async () => {
        data.produits = [produit(1), produit(2), produit(3)];
        fake.reglages.limite429 = 3;
        const rapport = await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblP').length, 3);
        assert.strictEqual(rapport.erreur, null);
    });

    it('un jeton ou une table invalide donne une erreur claire et la garde dans l\'état', async () => {
        process.env.AIRTABLE_TABLE_ID = 'tblINEXISTANTE';
        data.produits = [produit(1)];
        await assert.rejects(() => sync.resyncAllProducts(), /NOT_FOUND|Could not find/);
        assert.match(reglages.airtableSyncStatus.erreur, /NOT_FOUND/);
    });

    it('sans variables Airtable : erreur identifiable pour la manuelle, silence pour la synchro à chaud', async () => {
        delete process.env.AIRTABLE_TOKEN;
        data.produits = [produit(1)];
        await assert.rejects(() => sync.resyncAllProducts(), (e) => e.code === 'AIRTABLE_NOT_CONFIGURED');
        await sync.syncProductToAirtable(ID(1));
        await sync.syncManyProductsToAirtable([ID(1)]);
        await sync.deleteProductFromAirtable(ID(1));
        assert.strictEqual(fake.requetes.length, 0);
    });

    it('une panne d\'Airtable ne fait jamais échouer une synchro à chaud', async () => {
        await fake.arreter();
        process.env.AIRTABLE_API_URL = 'http://127.0.0.1:1/v0';
        data.produits = [produit(1)];
        await assert.doesNotReject(() => sync.syncProductToAirtable(ID(1)));
        await demarrer();
    });

    it('deux resynchros simultanées n\'en font qu\'une', async () => {
        data.produits = [produit(1)];
        const a = sync.resyncAllProducts();
        const b = sync.resyncAllProducts();
        assert.strictEqual(a, b);
        await a;
        const suivante = sync.resyncAllProducts();
        assert.notStrictEqual(suivante, a, 'une fois terminée, on peut relancer');
        await suivante; // jamais de promesse laissée en suspens : elle polluerait le test suivant
    });
});

describe('ventes par mois', () => {
    it('crée une ligne par mois et par produit, avec année et libellé', async () => {
        data.produits = [produit(1), produit(2, { purchasePrice: 0 })];
        data.commandes = [
            commande('o1', '2024-01-05', 'Delivered', [article(1, 2, 8000)]),
            commande('o2', '2024-01-20', 'Delivered', [article(1, 1, 8000), article(2, 3, 500)]),
            commande('o3', '2024-02-02', 'Shipped', [article(1, 4, 8000)]),
            commande('o4', '2024-02-03', 'Cancelled', [article(1, 9, 8000)]),
            commande('o5', '2024-02-04', 'pending_payment', [article(1, 9, 8000)]),
            commande('o6', '2024-02-09', 'Returned', [article(1, 1, 8000)]),
        ];
        await sync.resyncAllProducts();
        const lignes = fake.lignes('tblM');
        assert.strictEqual(lignes.length, 3);
        const jan = fake.parCle('tblM', 'ID Mois-Produit', `2024-01__${ID(1)}`)[0].fields;
        assert.strictEqual(jan['Quantité vendue'], 3);
        assert.strictEqual(jan["Chiffre d'affaires"], 24000);
        assert.strictEqual(jan["Coût d'achat"], 15000);
        assert.strictEqual(jan['Marge estimée'], 9000);
        assert.strictEqual(jan['Mois (libellé)'], 'Janvier 2024');
        const fev = fake.parCle('tblM', 'ID Mois-Produit', `2024-02__${ID(1)}`)[0].fields;
        assert.strictEqual(fev['Quantité vendue'], 4, 'ni annulée ni non payée');
        assert.strictEqual(fev['Quantité retournée'], 1);
    });

    it('les totaux par produit sont recalculés depuis les commandes, pas depuis salesCount', async () => {
        data.produits = [produit(1, { salesCount: 10 })]; // compteur gonflé par des annulations
        data.commandes = [
            commande('o1', '2024-01-05', 'Delivered', [article(1, 4, 8000)]),
            commande('o2', '2024-01-06', 'Cancelled', [article(1, 6, 8000)]),
        ];
        await sync.resyncAllProducts();
        const l = ligneProduit(1);
        assert.strictEqual(l['Quantité vendue'], 10, 'ancienne colonne inchangée');
        assert.strictEqual(l['Vendu net'], 4);
        assert.strictEqual(l["Chiffre d'affaires net"], 32000);
        assert.strictEqual(l['Dernière vente'], '2024-01-05');
    });

    it('un mois devenu vide (commandes annulées depuis) disparaît ; une ligne manuelle reste', async () => {
        data.produits = [produit(1)];
        data.commandes = [commande('o1', '2024-01-05', 'Delivered', [article(1, 2, 8000)])];
        fake.ajouter('tblM', { 'ID Mois-Produit': `2023-12__${ID(1)}`, 'Quantité vendue': 5 });
        fake.ajouter('tblM', { 'ID Mois-Produit': 'Total à la main' });
        await sync.resyncAllProducts();
        assert.strictEqual(fake.parCle('tblM', 'ID Mois-Produit', `2023-12__${ID(1)}`).length, 0);
        assert.strictEqual(fake.parCle('tblM', 'ID Mois-Produit', 'Total à la main').length, 1);
        assert.strictEqual(fake.parCle('tblM', 'ID Mois-Produit', `2024-01__${ID(1)}`).length, 1);
    });

    it('le nom de la boutique est repris dans les ventes', async () => {
        data.produits = [produit(1, { boutiqueId: 'B1' })];
        data.boutiques = [{ _id: 'B1', nom: 'Chez Awa' }];
        data.commandes = [commande('o1', '2024-01-05', 'Delivered', [article(1, 1, 8000, { boutiqueId: 'B1' })])];
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblM')[0].fields.Boutique, 'Chez Awa');
    });

    it('après une commande, les ventes du mois en cours sont mises à jour tout de suite', async () => {
        data.produits = [produit(1)];
        const maintenant = new Date();
        data.commandes = [commande('o1', maintenant, 'Order Placed', [article(1, 2, 8000)])];
        await sync.syncManyProductsToAirtable([ID(1)]);
        const mois = `${maintenant.getUTCFullYear()}-${String(maintenant.getUTCMonth() + 1).padStart(2, '0')}`;
        const l = fake.parCle('tblM', 'ID Mois-Produit', `${mois}__${ID(1)}`)[0];
        assert.ok(l, 'ligne du mois créée');
        assert.strictEqual(l.fields['Quantité vendue'], 2);
        assert.strictEqual(ligneProduit(1).Nom, 'Produit 1');
    });

    it('la synchro d\'une commande ne touche pas aux autres mois ni aux autres produits', async () => {
        data.produits = [produit(1), produit(2)];
        fake.ajouter('tblM', { 'ID Mois-Produit': `2020-05__${ID(1)}` });
        fake.ajouter('tblM', { 'ID Mois-Produit': `${new Date().toISOString().slice(0, 7)}__${ID(2)}` });
        data.commandes = [commande('o1', new Date(), 'Order Placed', [article(1, 1, 8000)])];
        await sync.syncManyProductsToAirtable([ID(1)]);
        assert.strictEqual(fake.parCle('tblM', 'ID Mois-Produit', `2020-05__${ID(1)}`).length, 1, 'autre mois : intact');
        assert.strictEqual(fake.parCle('tblM', 'ID Mois-Produit', `${new Date().toISOString().slice(0, 7)}__${ID(2)}`).length, 1, 'autre produit : intact');
    });

    it('sans table « Ventes mensuelles » configurée, le reste fonctionne', async () => {
        delete process.env.AIRTABLE_MONTHLY_TABLE_ID;
        data.produits = [produit(1)];
        data.commandes = [commande('o1', '2024-01-05', 'Delivered', [article(1, 2, 8000)])];
        await sync.resyncAllProducts();
        assert.strictEqual(fake.lignes('tblM').length, 0);
        assert.strictEqual(ligneProduit(1)['Vendu net'], 2);
    });

    it('un calcul de ventes en échec n\'empêche pas la synchro des produits, et est signalé', async () => {
        const avant = _deps.commandes;
        _deps.commandes = () => { throw new Error('base indisponible'); };
        data.produits = [produit(1)];
        const rapport = await sync.resyncAllProducts();
        _deps.commandes = avant;
        assert.strictEqual(fake.lignes('tblP').length, 1);
        assert.strictEqual(ligneProduit(1)['Vendu net'], undefined, 'colonne non écrasée par un faux zéro');
        assert.ok(rapport.avertissements.some((a) => a.includes('base indisponible')));
    });
});

describe('rapport', () => {
    it('est conservé dans les réglages et résumé en une phrase', async () => {
        data.produits = [produit(1), produit(2)];
        fake.ajouter('tblP', { 'ID Ramci': ID(50) });
        const rapport = await sync.resyncAllProducts(null, { declencheur: 'manuel' });
        assert.strictEqual(reglages.airtableSyncStatus.total, 2);
        assert.strictEqual(reglages.airtableSyncStatus.declencheur, 'manuel');
        assert.ok(reglages.airtableSyncStatus.date);
        assert.ok(Array.isArray(reglages.airtableSyncStatus.champsIgnores));
        const resume = sync.resumerRapport(rapport);
        assert.match(resume, /2 produit\(s\) vérifié\(s\)/);
        assert.match(resume, /2 ajouté\(s\)/);
        assert.match(resume, /1 ligne\(s\) obsolète\(s\)/);
    });

    it('le rapport d\'une boutique ne masque pas le dernier rapport global', async () => {
        data.produits = [produit(1, { boutiqueId: 'B1' }), produit(2)];
        data.boutiques = [{ _id: 'B1', nom: 'B1' }];
        await sync.resyncAllProducts();
        await sync.resyncAllProducts('B1');
        assert.strictEqual(reglages.airtableSyncStatus.portee, 'catalogue');
        assert.strictEqual(reglages.airtableSyncStatus.total, 2);
        assert.strictEqual(reglages.airtableSyncStatusBoutique.portee, 'boutique');
        assert.strictEqual(reglages.airtableSyncStatusBoutique.total, 1);
    });

    it('est sérialisable tel quel (aucun Set ni Map)', async () => {
        data.produits = [produit(1)];
        const rapport = await sync.resyncAllProducts();
        assert.doesNotThrow(() => JSON.parse(JSON.stringify(rapport)));
        assert.deepStrictEqual(JSON.parse(JSON.stringify(rapport)).champsIgnores, []);
    });
});

describe('cohérence avec la description des colonnes', () => {
    it('la synchro n\'envoie que des colonnes déclarées dans airtableSchema (sinon l\'installation les oublierait)', () => {
        const p = produit(1, { variants: [{ color: 'R', size: 'S', stock: 1, price: 1, offerPrice: 1 }], isArchived: true, archivedAt: new Date(), externalLink: 'https://x.y' });
        const stats = { vendu: 1, ca: 1, derniere: new Date() };
        const declare = (t) => new Set(noms(t));

        const inconnues = (champs, t) => Object.keys(champs).filter((k) => !declare(t).has(k));
        assert.deepStrictEqual(inconnues(sync.construireChamps(p, 'B', stats), 'produits'), []);
        assert.deepStrictEqual(inconnues(sync.construireLignesVariantes(p, 'B')[0], 'variantes'), []);
        const ligne = { cle: '2024-01__x', mois: '2024-01', nom: 'n', sku: 's', vendue: 1, retournee: 0, ca: 1, cout: 0, marge: 0, commandes: new Set(['a']) };
        assert.deepStrictEqual(inconnues(champsLigneMensuelle(ligne, 'B'), 'ventes'), []);
    });

    it('chaque table déclare sa colonne clé', () => {
        for (const spec of Object.values(TABLES)) {
            assert.ok(spec.colonnes.some((c) => c.nom === spec.cle), `${spec.libelle} : colonne clé « ${spec.cle} » absente`);
        }
    });
});

describe('fonctions pures', () => {
    it('planifierNettoyage : doublons, obsolètes, lignes manuelles', () => {
        const l = (recordId, cle, cree) => ({ recordId, cle, cree });
        const plan = sync.planifierNettoyage([
            l('a1', 'A', '2024-01-01'), l('a2', 'A', '2024-03-01'), l('a3', 'A', '2024-02-01'),
            l('b1', 'B', '2024-01-01'),
            l('m1', undefined, '2024-01-01'),
            l('z1', 'Z', '2024-01-01'),
        ], { attendues: new Set(['A', 'B']), supprimerHorsPortee: true });
        assert.deepStrictEqual(plan.doublons.sort(), ['a2', 'a3']);
        assert.deepStrictEqual(plan.obsoletes, ['z1']);
    });

    it('planifierNettoyage : hors périmètre rien n\'est supprimé', () => {
        const plan = sync.planifierNettoyage([{ recordId: 'z1', cle: 'Z', cree: '1' }],
            { attendues: new Set(['A']), supprimerHorsPortee: false, dansLaPortee: () => false });
        assert.deepStrictEqual(plan.obsoletes, []);
    });

    it('champsARetirer : retrouve la colonne citée, jamais la colonne clé', () => {
        const lot = [{ 'ID Ramci': 'x', Statut: 'Actif', Nom: 'n' }];
        assert.deepStrictEqual(sync.champsARetirer({ type: 'UNKNOWN_FIELD_NAME', message: 'Unknown field name: "Statut"' }, lot), ['Statut']);
        assert.deepStrictEqual(sync.champsARetirer({ type: 'INVALID_VALUE_FOR_COLUMN', message: 'Field "Nom" cannot accept the provided value.' }, lot), ['Nom']);
        assert.deepStrictEqual(sync.champsARetirer({ type: 'UNKNOWN_FIELD_NAME', message: 'Unknown field name: "ID Ramci"' }, lot, ['ID Ramci']), []);
        assert.deepStrictEqual(sync.champsARetirer({ type: 'INVALID_MULTIPLE_CHOICE_OPTIONS', message: 'Insufficient permissions to create new select option "Actif"' }, lot), ['Statut']);
        assert.deepStrictEqual(sync.champsARetirer({ type: 'AUTRE', message: '"Nom"' }, lot), []);
    });

    it('typeDeProduit et statutProduit', () => {
        assert.strictEqual(sync.typeDeProduit(produit(1)), 'Simple');
        assert.strictEqual(sync.statutProduit(produit(1, { isArchived: true }), 5), 'Archivé');
        assert.strictEqual(sync.statutProduit(produit(1), 0), 'Rupture de stock');
    });
});

describe('synchro automatique', () => {
    it('ne démarre pas si elle est désactivée ou si Airtable n\'est pas configuré', () => {
        process.env.AIRTABLE_AUTO_SYNC = 'off';
        assert.strictEqual(sync.demarrerSyncAutomatique(), null);
        delete process.env.AIRTABLE_AUTO_SYNC;
        delete process.env.AIRTABLE_TOKEN;
        assert.strictEqual(sync.demarrerSyncAutomatique(), null);
    });

    it('démarre quand tout est configuré, et s\'arrête proprement', () => {
        const poignee = sync.demarrerSyncAutomatique();
        assert.ok(poignee && typeof poignee.arreter === 'function');
        poignee.arreter();
    });
});