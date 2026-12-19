// ---------------------------------------------------------------------------
// Calcul des ventes par mois et par produit, pour le suivi Airtable.
//
// Ici : AUCUN accès base de données, AUCUN réseau. On reçoit des commandes
// (tableau, ou flux asynchrone) et on rend des chiffres. C'est ce qui permet de
// tester ces règles sans base.
//
// Pourquoi ne pas se contenter de `Product.salesCount` ?
//   Ce compteur monte à la commande et ne redescend JAMAIS : une commande
//   annulée ou retournée reste comptée comme vendue. Les chiffres ci-dessous
//   sont recalculés depuis les commandes, donc justes.
//
// Règles (modifiables ci-dessous) :
//   · « pending_payment » et « Cancelled » : jamais une vente ;
//   · « Returned » : comptée à part (« Quantité retournée »), hors chiffre
//     d'affaires ;
//   · tous les autres statuts (commande passée, confirmée, expédiée, livrée,
//     litige…) : une vente.
//   · Chiffre d'affaires = quantité × prix payé (priceAtOrder). Avant remise
//     par coupon et hors frais de livraison : ces deux montants sont attachés
//     à la commande entière, pas à un article.
//   · Mois = mois de la date de commande, en UTC (la Côte d'Ivoire est à UTC+0
//     toute l'année, donc identique à l'heure locale).
// ---------------------------------------------------------------------------

export const STATUTS_NON_VENDUS = ['pending_payment', 'Cancelled'];
export const STATUT_RETOURNE = 'Returned';

const MOIS_FR = [
    'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
    'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

const arrondi = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** '2024-01' pour une date quelconque (UTC) ; null si la date est invalide. */
export const cleMois = (valeur) => {
    const d = valeur instanceof Date ? valeur : new Date(valeur);
    if (Number.isNaN(d.getTime())) return null;
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** '2024-01' -> 'Janvier 2024' */
export const libelleMois = (cle) => {
    const [annee, mois] = String(cle).split('-');
    const nom = MOIS_FR[Number(mois) - 1];
    return nom ? `${nom} ${annee}` : String(cle);
};

/** Bornes [debut, fin[ d'un mois '2024-01', en UTC. */
export const bornesMois = (cle) => {
    const [annee, mois] = String(cle).split('-').map(Number);
    return {
        debut: new Date(Date.UTC(annee, mois - 1, 1)),
        fin: new Date(Date.UTC(annee, mois, 1)),
    };
};

export const cleLigneMois = (mois, idProduit) => `${mois}__${idProduit}`;

const MODELE_CLE_LIGNE = /^(\d{4}-\d{2})__(.+)$/;

/** Découpe 'AAAA-MM__idProduit' ; null si la clé n'a pas ce format. */
export const lireCleLigneMois = (cle) => {
    const m = MODELE_CLE_LIGNE.exec(String(cle || ''));
    return m ? { mois: m[1], idProduit: m[2] } : null;
};

/**
 * Agrège les commandes.
 *
 * @param commandes  tableau OU itérable asynchrone (curseur Mongoose) de
 *                   commandes { _id, createdAt, status, items:[…] }
 * @param options.produitsParId   Map id -> { purchasePrice } (coût d'achat)
 * @param options.filtre.produitIds  Set d'ids : ne garder que ces produits
 * @param options.filtre.mois        '2024-01' : ne garder que ce mois
 * @returns { lignes: Map(cle -> ligne), totauxProduits: Map(id -> totaux) }
 */
export const agregerVentes = async (commandes, { produitsParId = new Map(), filtre = {} } = {}) => {
    const { produitIds = null, mois: moisFiltre = null } = filtre;
    const lignes = new Map();
    const totauxProduits = new Map();

    for await (const commande of commandes) {
        const mois = cleMois(commande.createdAt);
        if (!mois) continue;
        if (moisFiltre && mois !== moisFiltre) continue;
        if (STATUTS_NON_VENDUS.includes(commande.status)) continue;

        const retournee = commande.status === STATUT_RETOURNE;
        const date = new Date(commande.createdAt);
        const idCommande = String(commande._id ?? '');

        for (const article of commande.items || []) {
            const idProduit = article.product ? String(article.product) : null;
            if (!idProduit) continue;
            if (produitIds && !produitIds.has(idProduit)) continue;

            const quantite = Number(article.quantity) || 0;
            if (quantite <= 0) continue;
            const prix = Number(article.priceAtOrder) || 0;

            const cle = cleLigneMois(mois, idProduit);
            let ligne = lignes.get(cle);
            if (!ligne) {
                ligne = {
                    cle, mois, idProduit,
                    nom: '', sku: '', boutiqueId: null, derniere: null,
                    vendue: 0, retournee: 0, ca: 0, cout: 0, marge: 0,
                    commandes: new Set(),
                };
                lignes.set(cle, ligne);
            }

            // Nom, code et boutique : ceux de la commande la plus récente.
            if (!ligne.derniere || date >= ligne.derniere) {
                ligne.derniere = date;
                if (article.name) ligne.nom = article.name;
                if (article.sku) ligne.sku = article.sku;
                ligne.boutiqueId = article.boutiqueId ? String(article.boutiqueId) : null;
            }

            if (retournee) {
                ligne.retournee += quantite;
                continue;
            }

            ligne.vendue += quantite;
            ligne.ca += quantite * prix;
            ligne.commandes.add(idCommande);

            // Coût et marge : seulement quand le prix d'achat est connu.
            const achat = Number(produitsParId.get(idProduit)?.purchasePrice) || 0;
            if (achat > 0) {
                ligne.cout += quantite * achat;
                ligne.marge += quantite * (prix - achat);
            }

            let totaux = totauxProduits.get(idProduit);
            if (!totaux) {
                totaux = { vendu: 0, ca: 0, derniere: null };
                totauxProduits.set(idProduit, totaux);
            }
            totaux.vendu += quantite;
            totaux.ca += quantite * prix;
            if (!totaux.derniere || date > totaux.derniere) totaux.derniere = date;
        }
    }

    return { lignes, totauxProduits };
};

/** Colonnes de la table « Ventes mensuelles » pour une ligne agrégée. */
export const champsLigneMensuelle = (ligne, nomBoutique = '', maintenant = new Date()) => ({
    'ID Mois-Produit': ligne.cle,
    'Mois': ligne.mois,
    'Mois (libellé)': libelleMois(ligne.mois),
    'Année': Number(ligne.mois.slice(0, 4)),
    'Produit': ligne.nom || '',
    'Code produit': ligne.sku || '',
    'Boutique': nomBoutique || '',
    'Quantité vendue': ligne.vendue,
    'Quantité retournée': ligne.retournee,
    "Chiffre d'affaires": arrondi(ligne.ca),
    "Coût d'achat": arrondi(ligne.cout),
    'Marge estimée': arrondi(ligne.marge),
    'Nombre de commandes': ligne.commandes.size,
    'Dernière synchro': maintenant.toISOString(),
});