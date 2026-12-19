import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
    cleMois, libelleMois, bornesMois, cleLigneMois, lireCleLigneMois,
    agregerVentes, champsLigneMensuelle,
} from '../services/airtableVentes.js';

const cmd = (id, createdAt, status, items) => ({ _id: id, createdAt: new Date(createdAt), status, items });
const art = (product, quantity, priceAtOrder, extra = {}) => ({ product, quantity, priceAtOrder, name: `Produit ${product}`, sku: `SKU-${product}`, ...extra });

describe('airtableVentes — mois', () => {
    it('cleMois donne AAAA-MM et refuse une date invalide', () => {
        assert.strictEqual(cleMois(new Date('2024-01-15T10:00:00Z')), '2024-01');
        assert.strictEqual(cleMois('2024-12-31T23:59:59Z'), '2024-12');
        assert.strictEqual(cleMois('pas une date'), null);
    });
    it('libelleMois écrit « Janvier 2024 »', () => {
        assert.strictEqual(libelleMois('2024-01'), 'Janvier 2024');
        assert.strictEqual(libelleMois('2025-08'), 'Août 2025');
        assert.strictEqual(libelleMois('2026-12'), 'Décembre 2026');
    });
    it('bornesMois couvre exactement un mois, y compris décembre', () => {
        const { debut, fin } = bornesMois('2024-12');
        assert.strictEqual(debut.toISOString(), '2024-12-01T00:00:00.000Z');
        assert.strictEqual(fin.toISOString(), '2025-01-01T00:00:00.000Z');
    });
    it('une commande à 23h59 le 31 reste dans son mois', () => {
        assert.strictEqual(cleMois('2024-01-31T23:59:59.999Z'), '2024-01');
        assert.strictEqual(cleMois('2024-02-01T00:00:00.000Z'), '2024-02');
    });
    it('la clé de ligne se lit dans les deux sens', () => {
        const cle = cleLigneMois('2024-01', 'abc123');
        assert.strictEqual(cle, '2024-01__abc123');
        assert.deepStrictEqual(lireCleLigneMois(cle), { mois: '2024-01', idProduit: 'abc123' });
        assert.strictEqual(lireCleLigneMois('ligne ajoutée à la main'), null);
        assert.strictEqual(lireCleLigneMois(undefined), null);
    });
});

describe('airtableVentes — agrégation', () => {
    it('regroupe par mois ET par produit', async () => {
        const { lignes } = await agregerVentes([
            cmd('o1', '2024-01-05', 'Delivered', [art('P1', 2, 1000)]),
            cmd('o2', '2024-01-20', 'Delivered', [art('P1', 1, 1000), art('P2', 3, 500)]),
            cmd('o3', '2024-02-02', 'Delivered', [art('P1', 4, 1000)]),
        ]);
        assert.strictEqual(lignes.size, 3);
        assert.strictEqual(lignes.get('2024-01__P1').vendue, 3);
        assert.strictEqual(lignes.get('2024-01__P1').ca, 3000);
        assert.strictEqual(lignes.get('2024-01__P2').vendue, 3);
        assert.strictEqual(lignes.get('2024-02__P1').vendue, 4);
    });

    it('ne compte jamais une commande non payée ou annulée comme une vente', async () => {
        const { lignes } = await agregerVentes([
            cmd('o1', '2024-01-05', 'pending_payment', [art('P1', 5, 1000)]),
            cmd('o2', '2024-01-06', 'Cancelled', [art('P1', 7, 1000)]),
            cmd('o3', '2024-01-07', 'Order Placed', [art('P1', 1, 1000)]),
        ]);
        assert.strictEqual(lignes.get('2024-01__P1').vendue, 1);
    });

    it('une commande retournée est comptée à part, hors chiffre d\'affaires', async () => {
        const { lignes, totauxProduits } = await agregerVentes([
            cmd('o1', '2024-01-05', 'Delivered', [art('P1', 3, 1000)]),
            cmd('o2', '2024-01-09', 'Returned', [art('P1', 2, 1000)]),
        ]);
        const l = lignes.get('2024-01__P1');
        assert.strictEqual(l.vendue, 3);
        assert.strictEqual(l.retournee, 2);
        assert.strictEqual(l.ca, 3000);
        assert.strictEqual(totauxProduits.get('P1').vendu, 3);
    });

    it('le salesCount gonflé par une annulation n\'influence plus rien : seul le réel compte', async () => {
        // 10 commandes passées, 6 annulées : salesCount dirait 10, la vérité est 4.
        const commandes = [];
        for (let i = 0; i < 10; i += 1) {
            commandes.push(cmd(`o${i}`, '2024-03-01', i < 6 ? 'Cancelled' : 'Delivered', [art('P1', 1, 100)]));
        }
        const { totauxProduits } = await agregerVentes(commandes);
        assert.strictEqual(totauxProduits.get('P1').vendu, 4);
    });

    it('marge et coût : seulement quand le prix d\'achat est connu', async () => {
        const produitsParId = new Map([['P1', { purchasePrice: 600 }], ['P2', { purchasePrice: 0 }]]);
        const { lignes } = await agregerVentes([
            cmd('o1', '2024-01-05', 'Delivered', [art('P1', 2, 1000), art('P2', 5, 400)]),
        ], { produitsParId });
        const p1 = lignes.get('2024-01__P1');
        assert.strictEqual(p1.cout, 1200);
        assert.strictEqual(p1.marge, 800);
        const p2 = lignes.get('2024-01__P2');
        assert.strictEqual(p2.ca, 2000);
        assert.strictEqual(p2.cout, 0);
        assert.strictEqual(p2.marge, 0); // inconnu : pas inventé
    });

    it('compte les commandes distinctes, pas les lignes d\'articles', async () => {
        const { lignes } = await agregerVentes([
            cmd('o1', '2024-01-05', 'Delivered', [art('P1', 1, 100), art('P1', 2, 100, { color: 'Rouge' })]),
            cmd('o2', '2024-01-06', 'Delivered', [art('P1', 1, 100)]),
        ]);
        assert.strictEqual(lignes.get('2024-01__P1').commandes.size, 2);
        assert.strictEqual(lignes.get('2024-01__P1').vendue, 4);
    });

    it('garde le nom et la boutique de la commande la plus récente', async () => {
        const { lignes } = await agregerVentes([
            cmd('o2', '2024-01-20', 'Delivered', [art('P1', 1, 100, { name: 'Nouveau nom', boutiqueId: 'B2' })]),
            cmd('o1', '2024-01-05', 'Delivered', [art('P1', 1, 100, { name: 'Ancien nom', boutiqueId: 'B1' })]),
        ]);
        const l = lignes.get('2024-01__P1');
        assert.strictEqual(l.nom, 'Nouveau nom');
        assert.strictEqual(l.boutiqueId, 'B2');
    });

    it('le filtre par mois et par produit ne garde que le périmètre demandé', async () => {
        const commandes = [
            cmd('o1', '2024-01-05', 'Delivered', [art('P1', 1, 100), art('P2', 1, 100)]),
            cmd('o2', '2024-02-05', 'Delivered', [art('P1', 1, 100)]),
        ];
        const { lignes } = await agregerVentes(commandes, { filtre: { mois: '2024-01', produitIds: new Set(['P1']) } });
        assert.deepStrictEqual([...lignes.keys()], ['2024-01__P1']);
    });

    it('accepte un flux asynchrone (curseur Mongoose)', async () => {
        async function* flux() {
            yield cmd('o1', '2024-01-05', 'Delivered', [art('P1', 2, 100)]);
            yield cmd('o2', '2024-01-06', 'Delivered', [art('P1', 3, 100)]);
        }
        const { lignes } = await agregerVentes(flux());
        assert.strictEqual(lignes.get('2024-01__P1').vendue, 5);
    });

    it('ignore sans planter les données incomplètes', async () => {
        const { lignes } = await agregerVentes([
            cmd('o1', 'date invalide', 'Delivered', [art('P1', 1, 100)]),
            cmd('o2', '2024-01-05', 'Delivered', [{ quantity: 1, priceAtOrder: 100 }]),     // sans produit
            cmd('o3', '2024-01-05', 'Delivered', [art('P1', 0, 100), art('P1', -2, 100)]),  // quantités nulles
            { _id: 'o4', createdAt: new Date('2024-01-05'), status: 'Delivered' },          // sans items
        ]);
        assert.strictEqual(lignes.size, 0);
    });

    it('champsLigneMensuelle produit les colonnes attendues, avec le libellé du mois', async () => {
        const { lignes } = await agregerVentes([cmd('o1', '2024-01-05', 'Delivered', [art('P1', 2, 1000)])],
            { produitsParId: new Map([['P1', { purchasePrice: 600 }]]) });
        const champs = champsLigneMensuelle(lignes.get('2024-01__P1'), 'Ma boutique', new Date('2026-01-01T00:00:00Z'));
        assert.strictEqual(champs['ID Mois-Produit'], '2024-01__P1');
        assert.strictEqual(champs['Mois (libellé)'], 'Janvier 2024');
        assert.strictEqual(champs['Année'], 2024);
        assert.strictEqual(champs["Chiffre d'affaires"], 2000);
        assert.strictEqual(champs['Marge estimée'], 800);
        assert.strictEqual(champs['Boutique'], 'Ma boutique');
        assert.strictEqual(champs['Nombre de commandes'], 1);
    });
});