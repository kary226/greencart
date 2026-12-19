import axios from 'axios';
import Product from '../models/Product.js';
import Boutique from '../models/Boutique.js';
import Order from '../models/Order.js';
import Setting from '../models/Setting.js';
import { TABLES } from './airtableSchema.js';
import {
    agregerVentes, champsLigneMensuelle, cleMois, libelleMois, bornesMois, lireCleLigneMois,
} from './airtableVentes.js';

// ---------------------------------------------------------------------------
// Synchro catalogue -> Airtable.
//
// Principe : Ramci (MongoDB) reste la seule source de vérité. Airtable n'est
// qu'un miroir pour le suivi. On pousse vers Airtable (jamais l'inverse) via un
// « upsert » sur une colonne clé : Airtable crée la ligne si elle n'existe pas,
// la met à jour sinon.
//
// Trois tables (les deux dernières sont facultatives) :
//   · Produits           1 ligne par produit            clé : « ID Ramci »
//   · Variantes          1 ligne par couleur × taille   clé : « ID Variante »
//   · Ventes mensuelles  1 ligne par mois et par produit clé : « ID Mois-Produit »
//
// Déclenchement :
//   · à chaud, après ajout / modification / archivage / suppression d'un produit
//     et après chaque commande (tâche de fond, n'échoue jamais la requête) ;
//   · à la demande (resyncAllProducts) ;
//   · AUTOMATIQUEMENT toutes les quelques heures (demarrerSyncAutomatique).
//
// Ce que la resynchro complète RÉPARE (c'est ce qui manquait) :
//   · une ligne dont le produit n'existe plus dans Ramci est retirée ;
//   · les doublons (même clé deux fois) sont retirés — ils bloquaient la mise
//     à jour du produit concerné ;
//   · une ligne supprimée à la main dans Airtable est recréée ;
//   · un produit archivé est marqué « Archivé » (colonnes Statut / Archivé).
//
// Les lignes ajoutées à la main dans Airtable (sans clé) ne sont JAMAIS touchées.
//
// Une colonne absente d'Airtable ne bloque plus rien : elle est ignorée et
// signalée dans le rapport. Idem pour une valeur refusée sur un seul produit.
// ---------------------------------------------------------------------------

const API_URL_DEFAUT = 'https://api.airtable.com/v0';
const apiBase = () => process.env.AIRTABLE_API_URL || API_URL_DEFAUT;

const VARIANT_PRODUCT_FIELD = 'ID Produit'; // rattache chaque ligne de Variantes à son produit
const BATCH_SIZE = 10;                       // limite imposée par l'API Airtable par requête
const SEUIL_STOCK_FAIBLE = 5;
const MAX_ECHECS_RAPPORT = 50;
const MAX_AVERTISSEMENTS = 30;
const DUREE_MEMOIRE_COLONNES_MS = 30 * 60 * 1000;

const CLE_ETAT = 'airtableSyncStatus';   // dernier rapport de resynchro complète du catalogue
const CLE_ETAT_BOUTIQUE = 'airtableSyncStatusBoutique'; // idem pour une boutique seule (ne doit pas masquer le global)
const CLE_ERREUR = 'airtableSyncErreur'; // dernière erreur d'une synchro « à chaud »

const pause = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve());
// Airtable tolère ~5 requêtes/seconde par base.
const pauseLots = () => pause(Number(process.env.AIRTABLE_PAUSE_MS ?? 250));

// ---------------------------------------------------------------------------
// Accès aux données — regroupé ici pour pouvoir être remplacé dans les tests.
// ---------------------------------------------------------------------------
export const _deps = {
    produits: (filtre) => Product.find(filtre).lean(),
    produit: (id) => Product.findById(id).lean(),
    produitsParIds: (ids) => Product.find({ _id: { $in: ids } }).lean(),
    boutiques: (ids) => Boutique.find({ _id: { $in: ids } }).select('nom').lean(),
    // Curseur : les commandes sont lues au fil de l'eau, jamais toutes en mémoire.
    commandes: (filtre) => Order.find(filtre)
        .select('createdAt status items.product items.quantity items.priceAtOrder items.name items.sku items.boutiqueId')
        .lean()
        .cursor(),
    enregistrerReglage: (key, value) => Setting.findOneAndUpdate(
        { key }, { key, value, updatedAt: new Date() }, { upsert: true }
    ),
};

export const getConfig = () => {
    const token = process.env.AIRTABLE_TOKEN;
    const baseId = process.env.AIRTABLE_BASE_ID;
    const tableId = process.env.AIRTABLE_TABLE_ID;
    const variantsTableId = process.env.AIRTABLE_VARIANTS_TABLE_ID || null;
    const monthlyTableId = process.env.AIRTABLE_MONTHLY_TABLE_ID || null;
    if (!token || !baseId || !tableId) return null;
    return { token, baseId, tableId, variantsTableId, monthlyTableId };
};

// ---------------------------------------------------------------------------
// Couche réseau : reprises automatiques
// ---------------------------------------------------------------------------

const estTransitoire = (e) => {
    const statut = e.response?.status;
    if (statut === 429 || (statut >= 500 && statut < 600)) return true;
    return !e.response && ['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'EAI_AGAIN', 'ENOTFOUND'].includes(e.code);
};

// Une limite de débit ou une coupure brève ne doit pas faire perdre une mise à
// jour : on réessaie en attendant de plus en plus longtemps.
const avecReprises = async (fn, reprises) => {
    let essai = 0;
    for (;;) {
        try {
            return await fn();
        } catch (e) {
            if (essai >= reprises || !estTransitoire(e)) throw e;
            const retryAfter = Number(e.response?.headers?.['retry-after']);
            const base = Number(process.env.AIRTABLE_RETRY_MS ?? 1000);
            const attente = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : base * 2 ** essai;
            essai += 1;
            await pause(Math.min(attente, 30000));
        }
    }
};

export const messageErreur = (e) => {
    const err = e?.response?.data?.error;
    if (err) return typeof err === 'string' ? err : `${err.type || 'ERREUR'} : ${err.message || ''}`.trim();
    return e?.message || String(e);
};

const creerClient = (config, tableId, reprises) => {
    const http = axios.create({
        baseURL: `${apiBase()}/${config.baseId}/${tableId}`,
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        timeout: 15000,
    });
    return {
        get: (params) => avecReprises(() => http.get('', { params }), reprises),
        patch: (corps) => avecReprises(() => http.patch('', corps), reprises),
        del: (params) => avecReprises(() => http.delete('', { params }), reprises),
    };
};

// `reprises` : peu pour une synchro « à chaud » (la requête d'un utilisateur
// l'attend), davantage pour une resynchro complète (tâche de fond).
const creerTables = (config, { reprises = 3 } = {}) => {
    const fabrique = (spec, tableId) => ({
        libelle: spec.libelle,
        mergeField: spec.cle,
        cle: `${config.baseId}/${tableId}`,
        client: creerClient(config, tableId, reprises),
    });
    return {
        produits: fabrique(TABLES.produits, config.tableId),
        variantes: config.variantsTableId ? fabrique(TABLES.variantes, config.variantsTableId) : null,
        ventes: config.monthlyTableId ? fabrique(TABLES.ventes, config.monthlyTableId) : null,
    };
};

// ---------------------------------------------------------------------------
// Rapport
// ---------------------------------------------------------------------------

const nouveauRapport = ({ portee = 'produit', declencheur = 'auto' } = {}) => ({
    date: new Date().toISOString(),
    portee,
    declencheur,
    total: 0,
    archives: 0,
    tables: {},
    echecs: [],
    avertissements: [],
    champsIgnores: new Set(),
    refus: new Map(),
    dureeMs: 0,
    erreur: null,
});

const statsDe = (rapport, table) => {
    if (!rapport.tables[table.libelle]) {
        rapport.tables[table.libelle] = { crees: 0, misAJour: 0, supprimes: 0, doublons: 0, echecs: 0 };
    }
    return rapport.tables[table.libelle];
};

const avertir = (rapport, texte) => {
    if (rapport.avertissements.length < MAX_AVERTISSEMENTS) rapport.avertissements.push(texte);
};

const finaliserRapport = (rapport, debut) => {
    const { refus, champsIgnores, ...reste } = rapport;
    return { ...reste, champsIgnores: [...champsIgnores].sort(), dureeMs: Date.now() - debut };
};

export const resumerRapport = (rapport) => {
    const p = rapport.tables?.Produits || {};
    const morceaux = [`${rapport.total} produit(s) vérifié(s)`];
    if (p.crees) morceaux.push(`${p.crees} ajouté(s)`);
    if (p.misAJour) morceaux.push(`${p.misAJour} mis à jour`);
    const retirees = Object.values(rapport.tables || {})
        .reduce((somme, t) => somme + (t.supprimes || 0) + (t.doublons || 0), 0);
    if (retirees) morceaux.push(`${retirees} ligne(s) obsolète(s) ou en double retirée(s)`);
    if (rapport.echecs?.length) morceaux.push(`${rapport.echecs.length} échec(s)`);
    if (rapport.champsIgnores?.length) morceaux.push(`${rapport.champsIgnores.length} colonne(s) absente(s) d'Airtable`);
    return `${morceaux.join(' · ')}.`;
};

// Dernier rapport / dernière erreur : lisibles depuis Paramètres.
const sauverReglage = (key, value) => {
    try {
        const suite = _deps.enregistrerReglage(key, value);
        return Promise.resolve(suite).catch(() => {});
    } catch {
        return Promise.resolve();
    }
};

let derniereErreurNotee = 0;
const noterErreur = (source, e) => {
    const message = messageErreur(e);
    console.error(`❌ Airtable (${source}) :`, message);
    const maintenant = Date.now();
    if (maintenant - derniereErreurNotee < 60000) return; // une écriture par minute au plus
    derniereErreurNotee = maintenant;
    sauverReglage(CLE_ERREUR, { date: new Date().toISOString(), source, message });
};

// ---------------------------------------------------------------------------
// Colonnes absentes / valeurs refusées
// ---------------------------------------------------------------------------

const memoireColonnes = new Map(); // table -> { noms:Set, depuis }

const colonnesIgnorees = (table) => {
    const m = memoireColonnes.get(table.cle);
    if (!m) return new Set();
    if (Date.now() - m.depuis > DUREE_MEMOIRE_COLONNES_MS) {
        memoireColonnes.delete(table.cle);
        return new Set();
    }
    return m.noms;
};

const ignorerColonne = (table, nom, rapport) => {
    let m = memoireColonnes.get(table.cle);
    if (!m) {
        m = { noms: new Set(), depuis: Date.now() };
        memoireColonnes.set(table.cle, m);
    }
    m.noms.add(nom);
    rapport.champsIgnores.add(`${table.libelle} › ${nom}`);
};

export const reinitialiserColonnesIgnorees = () => memoireColonnes.clear();

const sansColonnes = (champs, noms) => {
    if (!noms.size) return champs;
    return Object.fromEntries(Object.entries(champs).filter(([nom]) => !noms.has(nom)));
};

const TYPES_ERREUR_COLONNE = new Set(['UNKNOWN_FIELD_NAME', 'INVALID_VALUE_FOR_COLUMN', 'INVALID_MULTIPLE_CHOICE_OPTIONS']);

/**
 * Airtable cite la colonne fautive entre guillemets dans son message
 * (« Unknown field name: "Statut" »). On en déduit quelles colonnes retirer.
 * Pour une option de liste refusée, c'est la VALEUR qui est citée : on retrouve
 * alors la colonne par sa valeur.
 */
export const champsARetirer = (erreur, enregistrements, proteges = []) => {
    if (!erreur || !TYPES_ERREUR_COLONNE.has(erreur.type)) return [];
    const cites = [...String(erreur.message || '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const parValeur = erreur.type === 'INVALID_MULTIPLE_CHOICE_OPTIONS';
    const noms = new Set();
    for (const champs of enregistrements) {
        for (const [nom, valeur] of Object.entries(champs)) {
            if (cites.includes(nom) || (parValeur && cites.includes(String(valeur)))) noms.add(nom);
        }
    }
    proteges.forEach((p) => noms.delete(p));
    return [...noms];
};

const noterRefus = (table, nom, cle, rapport) => {
    const k = `${table.libelle} › ${nom}`;
    const n = (rapport.refus.get(k) || 0) + 1;
    rapport.refus.set(k, n);
    avertir(rapport, `${table.libelle} : la valeur de « ${nom} » a été refusée pour ${cle}.`);
    // Refusée partout (ex. colonne calculée) : inutile d'insister à chaque ligne.
    if (n >= 3) ignorerColonne(table, nom, rapport);
};

// ---------------------------------------------------------------------------
// Écriture : upsert tolérant
// ---------------------------------------------------------------------------

const estFatale = (e, table) => {
    const statut = e.response?.status;
    if (statut === 401 || statut === 403 || statut === 404) return true; // jeton, droits, table introuvable
    const err = e.response?.data?.error;
    return statut === 422 && err?.type === 'UNKNOWN_FIELD_NAME'
        && String(err.message || '').includes(`"${table.mergeField}"`);       // la colonne clé n'existe pas
};

const upsertLot = async (table, lot, rapport) => {
    const ignorees = colonnesIgnorees(table);
    let enregistrements = lot.map((champs) => sansColonnes(champs, ignorees));

    for (let essai = 0; essai < 8; essai += 1) {
        try {
            const { data } = await table.client.patch({
                performUpsert: { fieldsToMergeOn: [table.mergeField] },
                records: enregistrements.map((fields) => ({ fields })),
                typecast: true,
            });
            return {
                crees: data?.createdRecords?.length ?? 0,
                misAJour: data?.updatedRecords?.length ?? 0,
            };
        } catch (e) {
            const err = e.response?.data?.error;
            if (e.response?.status === 422 && err && typeof err === 'object') {
                const fautives = champsARetirer(err, enregistrements, [table.mergeField]);
                if (fautives.length) {
                    const colonneAbsente = err.type === 'UNKNOWN_FIELD_NAME';
                    if (colonneAbsente) {
                        // Colonne inexistante : on la retire pour tout le monde.
                        fautives.forEach((nom) => ignorerColonne(table, nom, rapport));
                        enregistrements = enregistrements.map((c) => sansColonnes(c, new Set(fautives)));
                        continue;
                    }
                    if (enregistrements.length === 1) {
                        // Valeur refusée sur UN produit : on retire la colonne pour lui seul.
                        fautives.forEach((nom) => noterRefus(table, nom, enregistrements[0][table.mergeField], rapport));
                        enregistrements = enregistrements.map((c) => sansColonnes(c, new Set(fautives)));
                        continue;
                    }
                    // Lot de plusieurs : l'appelant retentera ligne par ligne, pour ne
                    // pas priver les autres produits d'une colonne à cause d'un seul.
                }
            }
            throw e;
        }
    }
    throw new Error('Airtable refuse trop de colonnes à la fois.');
};

const echapperFormule = (valeur) => String(valeur).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const parCreation = (a, b) => String(a.cree).localeCompare(String(b.cree)) || a.recordId.localeCompare(b.recordId);

const upsertTout = async (table, enregistrements, rapport) => {
    const stats = statsDe(rapport, table);
    for (let i = 0; i < enregistrements.length; i += BATCH_SIZE) {
        const lot = enregistrements.slice(i, i + BATCH_SIZE);
        try {
            const r = await upsertLot(table, lot, rapport);
            stats.crees += r.crees;
            stats.misAJour += r.misAJour;
        } catch (e) {
            if (estFatale(e, table) || e.response?.status !== 422) throw e;
            // Un seul enregistrement fautif ne doit pas faire perdre les neuf autres.
            for (const champs of lot) {
                try {
                    const r = await upsertLot(table, [champs], rapport);
                    stats.crees += r.crees;
                    stats.misAJour += r.misAJour;
                } catch (e2) {
                    if (estFatale(e2, table)) throw e2;
                    stats.echecs += 1;
                    if (rapport.echecs.length < MAX_ECHECS_RAPPORT) {
                        rapport.echecs.push({
                            table: table.libelle,
                            cle: champs[table.mergeField],
                            message: messageErreur(e2),
                        });
                    }
                }
            }
        }
        await pauseLots();
    }
};

// ---------------------------------------------------------------------------
// Lecture / nettoyage
// ---------------------------------------------------------------------------

const listerLignes = async (table, { champs = [], formule } = {}) => {
    const lignes = [];
    let offset;
    do {
        const params = new URLSearchParams();
        params.append('pageSize', '100');
        champs.forEach((c) => params.append('fields[]', c));
        if (formule) params.append('filterByFormula', formule);
        if (offset) params.append('offset', offset);

        const { data } = await table.client.get(params);
        (data.records || []).forEach((r) => lignes.push({
            recordId: r.id,
            cree: r.createdTime || '',
            champs: r.fields || {},
        }));
        offset = data.offset;
        if (offset) await pauseLots();
    } while (offset);
    return lignes;
};

const STATUTS_DEJA_SUPPRIME = [404, 422];

// Une ligne déjà supprimée à la main dans Airtable ne doit pas bloquer les autres.
const supprimerLignes = async (table, recordIds) => {
    let supprimees = 0;
    for (let i = 0; i < recordIds.length; i += BATCH_SIZE) {
        const lot = recordIds.slice(i, i + BATCH_SIZE);
        const params = new URLSearchParams();
        lot.forEach((id) => params.append('records[]', id));
        try {
            await table.client.del(params);
            supprimees += lot.length;
        } catch (e) {
            if (!STATUTS_DEJA_SUPPRIME.includes(e.response?.status)) throw e;
            for (const id of lot) {
                const seule = new URLSearchParams();
                seule.append('records[]', id);
                try {
                    await table.client.del(seule);
                    supprimees += 1;
                } catch (e2) {
                    if (!STATUTS_DEJA_SUPPRIME.includes(e2.response?.status)) throw e2;
                }
            }
        }
        await pauseLots();
    }
    return supprimees;
};

/**
 * Décide quelles lignes Airtable retirer. Fonction pure.
 *
 * @param lignes  [{ recordId, cree, cle, … }] — les lignes sans `cle` (ajoutées
 *                à la main) sont ignorées : on n'y touche jamais.
 * @param attendues  Set des clés qui doivent exister après la synchro
 * @param dansLaPortee  (ligne) => vrai si la ligne relève du périmètre traité
 * @param supprimerHorsPortee  retirer aussi ce qui sort du périmètre (produit
 *                supprimé de Ramci). Faux pour une resynchro limitée à une boutique.
 *
 * @returns { doublons, obsoletes }
 *   · doublons  : lignes en trop pour une clé attendue (on garde la plus ancienne) ;
 *   · obsoletes : lignes dont la clé n'est plus attendue.
 */
export const planifierNettoyage = (lignes, { attendues, dansLaPortee = () => false, supprimerHorsPortee = false }) => {
    const parCle = new Map();
    for (const ligne of lignes) {
        if (!ligne.cle) continue;
        if (!parCle.has(ligne.cle)) parCle.set(ligne.cle, []);
        parCle.get(ligne.cle).push(ligne);
    }

    const doublons = [];
    const obsoletes = [];
    for (const [cle, rows] of parCle) {
        rows.sort(parCreation);
        if (attendues.has(cle)) {
            rows.slice(1).forEach((r) => doublons.push(r.recordId));
        } else if (supprimerHorsPortee || rows.some(dansLaPortee)) {
            rows.forEach((r) => obsoletes.push(r.recordId));
        }
    }
    return { doublons, obsoletes };
};

// Resynchro d'UN produit en échec : on cherche un doublon (la cause la plus
// fréquente après une manipulation à la main), on le retire, on réessaie.
const upsertUn = async (table, champs, rapport) => {
    try {
        const r = await upsertLot(table, [champs], rapport);
        const stats = statsDe(rapport, table);
        stats.crees += r.crees;
        stats.misAJour += r.misAJour;
    } catch (e) {
        if (estFatale(e, table) || e.response?.status !== 422) throw e;
        const cle = champs[table.mergeField];
        const lignes = await listerLignes(table, {
            champs: [table.mergeField],
            formule: `{${table.mergeField}} = "${echapperFormule(cle)}"`,
        });
        if (lignes.length <= 1) throw e;
        const [, ...enTrop] = lignes
            .map((l) => ({ recordId: l.recordId, cree: l.cree }))
            .sort(parCreation);
        await supprimerLignes(table, enTrop.map((l) => l.recordId));
        const r = await upsertLot(table, [champs], rapport);
        const stats = statsDe(rapport, table);
        stats.crees += r.crees;
        stats.misAJour += r.misAJour;
        stats.doublons += enTrop.length;
    }
};

// ---------------------------------------------------------------------------
// Construction des lignes « Produits »
// ---------------------------------------------------------------------------

const arrondi = (n) => Math.round((Number(n) || 0) * 100) / 100;
const jour = (d) => new Date(d).toISOString().slice(0, 10);

const variantesDe = (product) => product.variants || [];

export const typeDeProduit = (product) => {
    const variantes = variantesDe(product);
    if (variantes.length === 0) return 'Simple';
    const couleurs = variantes.some((v) => v.color);
    const tailles = variantes.some((v) => v.size);
    if (couleurs && tailles) return 'Couleurs × tailles';
    if (couleurs) return 'Couleurs';
    return product.labelType === 'variant' ? 'Options' : 'Tailles';
};

// Un produit « Tailles » peut être libellé « Taille » (S, M, L) ou « Variante »
// (Pastèque, Orange…). Les deux n'allaient pas dans la même colonne : les
// options de type « variante » finissaient dans « Tailles », ce qui n'a aucun sens.
const resumerTaillesEtCouleurs = (product) => {
    const variantes = variantesDe(product);
    const etiquettes = new Set();
    const couleurs = new Set();

    if (variantes.length > 0) {
        variantes.forEach((v) => {
            if (v.size) etiquettes.add(v.size);
            if (v.color) couleurs.add(v.color);
        });
    } else if (product.size) {
        etiquettes.add(product.size);
    }

    const liste = [...etiquettes].join(', ');
    const sontDesOptions = product.labelType === 'variant';
    return {
        tailles: sontDesOptions ? '' : liste,
        options: sontDesOptions ? liste : '',
        couleurs: [...couleurs].join(', '),
    };
};

const quantiteRestante = (product) => {
    const variantes = variantesDe(product);
    if (variantes.length > 0) return variantes.reduce((somme, v) => somme + (v.stock || 0), 0);
    return product.stock || 0;
};

const prixVenteVariante = (v, base) => v.offerPrice || v.price || base;

const fourchettePrixVente = (product) => {
    const base = product.offerPrice || product.price || 0;
    const variantes = variantesDe(product);
    if (variantes.length === 0) return { min: base, max: base };
    const prix = variantes.map((v) => prixVenteVariante(v, base));
    return { min: Math.min(...prix), max: Math.max(...prix) };
};

const valeurStockVente = (product) => {
    const base = product.offerPrice || product.price || 0;
    const variantes = variantesDe(product);
    if (variantes.length === 0) return (product.stock || 0) * base;
    return variantes.reduce((somme, v) => somme + (v.stock || 0) * prixVenteVariante(v, base), 0);
};

export const statutProduit = (product, restante) => {
    if (product.isArchived) return 'Archivé';
    if (!product.inStock || restante <= 0) return 'Rupture de stock';
    return 'Actif';
};

/**
 * Colonnes de la table « Produits » pour un produit.
 * @param stats  { vendu, ca, derniere } calculé depuis les commandes. Absent :
 *               les colonnes de ventes ne sont pas envoyées (donc pas écrasées).
 */
export const construireChamps = (product, boutiqueNom, stats = null, maintenant = new Date()) => {
    const { tailles, options, couleurs } = resumerTaillesEtCouleurs(product);
    const restante = quantiteRestante(product);
    const prixAchat = product.purchasePrice || 0;
    const prixVente = product.offerPrice || product.price || 0;
    const { min, max } = fourchettePrixVente(product);
    const archive = !!product.isArchived;
    const ajout = product.createdAt ? new Date(product.createdAt) : null;
    const modifie = product.updatedAt ? new Date(product.updatedAt) : null;
    const moisAjout = ajout ? cleMois(ajout) : null;

    const champs = {
        'Nom': product.name || '',
        'Code produit': product.sku || '',
        // null (et non « absent ») : sinon un lien retiré dans Ramci resterait dans Airtable.
        'Lien supplémentaire': product.externalLink || null,
        "Prix d'achat": prixAchat,
        'Prix de vente': prixVente,
        'Prix barré': product.price || 0,
        'Prix min': min,
        'Prix max': max,
        'Marge estimée': prixAchat ? Math.max(0, prixVente - prixAchat) : 0,

        'Quantité restante': restante,
        'En stock': !!product.inStock,
        'Stock faible': !archive && restante > 0 && restante <= SEUIL_STOCK_FAIBLE,
        'Valeur du stock (achat)': arrondi(restante * prixAchat),
        'Valeur du stock (vente)': arrondi(valeurStockVente(product)),

        'Type de produit': typeDeProduit(product),
        'Nombre de variantes': variantesDe(product).length,
        'Tailles': tailles,
        'Options': options,
        'Couleurs': couleurs,
        'Catégories': (product.categories || []).join(', '),

        'Statut': statutProduit(product, restante),
        'Archivé': archive,
        "Date d'archivage": archive && product.archivedAt ? jour(product.archivedAt) : null,
        'Boutique': boutiqueNom || '',
        'Origine': product.origine === 'commercant' ? 'Commerçant' : 'Plateforme',
        'Retour possible': product.retourPossible !== false,

        "Date d'ajout": ajout ? jour(ajout) : null,
        "Mois d'ajout": moisAjout || '',
        "Mois d'ajout (libellé)": moisAjout ? libelleMois(moisAjout) : '',
        "Année d'ajout": ajout ? ajout.getUTCFullYear() : null,
        'Dernière modification': modifie ? modifie.toISOString() : null,

        'Quantité vendue': product.salesCount || 0,

        'ID Ramci': product._id.toString(),
        'Dernière synchro': maintenant.toISOString(),
    };

    if (stats) {
        champs['Vendu net'] = stats.vendu || 0;
        champs["Chiffre d'affaires net"] = arrondi(stats.ca);
        champs['Dernière vente'] = stats.derniere ? jour(stats.derniere) : null;
    }
    return champs;
};

const resoudreNomsBoutiques = async (products) => {
    const ids = [...new Set(products.filter((p) => p.boutiqueId).map((p) => p.boutiqueId.toString()))];
    if (ids.length === 0) return new Map();
    const boutiques = await _deps.boutiques(ids);
    return new Map(boutiques.map((b) => [b._id.toString(), b.nom]));
};

const nomBoutiqueDe = (product, nomParBoutique) =>
    (product.boutiqueId ? nomParBoutique.get(product.boutiqueId.toString()) : '') || '';

// ---------------------------------------------------------------------------
// Table « Variantes » — stock détaillé par couleur × taille
// ---------------------------------------------------------------------------

// Clé stable = produit + couleur + taille, car les _id des variantes Mongo sont
// régénérés à chaque modification du produit.
export const construireLignesVariantes = (product, boutiqueNom, maintenant = new Date()) => {
    const variantes = variantesDe(product);
    const prixBarreBase = product.price || 0;
    const prixVenteBase = product.offerPrice || product.price || 0;
    const idProduit = product._id.toString();

    const sources = variantes.length > 0
        ? variantes.map((v) => ({
            couleur: v.color || '',
            taille: v.size || '',
            stock: v.stock || 0,
            prixVente: v.offerPrice || v.price || prixVenteBase,
            prixBarre: v.price || prixBarreBase,
        }))
        : [{
            couleur: '',
            taille: product.size || '',
            stock: product.stock || 0,
            prixVente: prixVenteBase,
            prixBarre: prixBarreBase,
        }];

    // Deux variantes identiques (donnée historique) : on additionne le stock
    // plutôt que d'envoyer deux fois la même clé dans une requête.
    const parCle = new Map();
    sources.forEach((s) => {
        const cle = `${idProduit}__${s.couleur}__${s.taille}`;
        const existante = parCle.get(cle);
        if (existante) {
            existante.Stock += s.stock;
            return;
        }
        parCle.set(cle, {
            'Produit': product.name || '',
            'Code produit': product.sku || '',
            'Couleur': s.couleur,
            'Taille / Variante': s.taille,
            'Stock': s.stock,
            'Prix de vente': s.prixVente,
            'Prix barré': s.prixBarre,
            'Boutique': boutiqueNom || '',
            'Archivé': !!product.isArchived,
            [VARIANT_PRODUCT_FIELD]: idProduit,
            'ID Variante': cle,
            'Dernière synchro': maintenant.toISOString(),
        });
    });
    return [...parCle.values()];
};

// Pousse les variantes de `products`, puis retire les lignes devenues inutiles
// (couleur ou taille supprimée du produit).
//  · listerTout : lit toute la table (resynchro complète) plutôt qu'un filtre
//    par produit.
//  · supprimerOrphelins : retire aussi les lignes dont le produit n'existe plus.
//    Jamais pour une resynchro limitée à une boutique.
const syncVariantes = async (tables, products, nomParBoutique, rapport, { listerTout = false, supprimerOrphelins = false } = {}) => {
    const table = tables.variantes;
    if (!table) return;

    const lignes = products.flatMap((p) => construireLignesVariantes(p, nomBoutiqueDe(p, nomParBoutique)));
    const idsProduits = new Set(products.map((p) => p._id.toString()));
    if (idsProduits.size === 0 && !listerTout) return;

    const formule = listerTout
        ? undefined
        : `OR(${[...idsProduits].map((id) => `{${VARIANT_PRODUCT_FIELD}} = "${echapperFormule(id)}"`).join(',')})`;

    const existantes = (await listerLignes(table, { champs: [table.mergeField, VARIANT_PRODUCT_FIELD], formule }))
        .map((l) => ({ ...l, cle: l.champs[table.mergeField], idProduit: l.champs[VARIANT_PRODUCT_FIELD] }))
        .filter((l) => l.idProduit); // une ligne sans « ID Produit » est une ligne manuelle : jamais touchée

    const plan = planifierNettoyage(existantes, {
        attendues: new Set(lignes.map((l) => l[table.mergeField])),
        dansLaPortee: (l) => idsProduits.has(l.idProduit),
        supprimerHorsPortee: supprimerOrphelins,
    });

    const stats = statsDe(rapport, table);
    stats.doublons += await supprimerLignes(table, plan.doublons);
    await upsertTout(table, lignes, rapport);
    stats.supprimes += await supprimerLignes(table, plan.obsoletes);
};

// ---------------------------------------------------------------------------
// Table « Ventes mensuelles »
// ---------------------------------------------------------------------------

const calculerVentes = ({ produitsParId, filtre = {} }) => {
    const filtreCommandes = {};
    if (filtre.mois) {
        const { debut, fin } = bornesMois(filtre.mois);
        filtreCommandes.createdAt = { $gte: debut, $lt: fin };
    }
    if (filtre.produitIds) filtreCommandes['items.product'] = { $in: [...filtre.produitIds] };
    return agregerVentes(_deps.commandes(filtreCommandes), { produitsParId, filtre });
};

// Pousse les lignes calculées, puis retire celles qui n'ont plus lieu d'être
// (ex. toutes les commandes d'un mois annulées depuis). `mois` / `produitIds`
// limitent le périmètre : hors de ce périmètre, rien n'est supprimé.
const syncVentes = async (tables, rapport, { lignes, produitIds = null, mois = null }) => {
    const table = tables.ventes;
    if (!table) return;

    const liste = [...lignes.values()];
    const idsBoutiques = [...new Set(liste.map((l) => l.boutiqueId).filter(Boolean))];
    const nomsBoutiques = idsBoutiques.length
        ? new Map((await _deps.boutiques(idsBoutiques)).map((b) => [b._id.toString(), b.nom]))
        : new Map();

    const enregistrements = liste.map((l) => champsLigneMensuelle(l, nomsBoutiques.get(l.boutiqueId) || ''));
    const attendues = new Set(enregistrements.map((f) => f[table.mergeField]));

    const existantes = (await listerLignes(table, { champs: [table.mergeField] }))
        .map((l) => {
            const cle = l.champs[table.mergeField];
            return { ...l, cle: lireCleLigneMois(cle) ? cle : undefined }; // clé d'un autre format : ligne manuelle
        });

    const plan = planifierNettoyage(existantes, {
        attendues,
        dansLaPortee: (l) => {
            const d = lireCleLigneMois(l.cle);
            return !!d && (!mois || d.mois === mois) && (!produitIds || produitIds.has(d.idProduit));
        },
        supprimerHorsPortee: false,
    });

    const stats = statsDe(rapport, table);
    stats.doublons += await supprimerLignes(table, plan.doublons);
    await upsertTout(table, enregistrements, rapport);
    stats.supprimes += await supprimerLignes(table, plan.obsoletes);
};

const mettreAJourVentesDuMois = async (tables, rapport, produitIds, products) => {
    if (!tables.ventes) return;
    const mois = cleMois(new Date());
    const produitsParId = new Map(products.map((p) => [p._id.toString(), p]));
    const { lignes } = await calculerVentes({ produitsParId, filtre: { produitIds, mois } });
    await syncVentes(tables, rapport, { lignes, produitIds, mois });
};

// ---------------------------------------------------------------------------
// Synchro « à chaud »
// ---------------------------------------------------------------------------

// Synchronise UN produit (après ajout/modif/archivage/changement de stock).
// Fire-and-forget côté appelant : jamais censée faire échouer la requête.
export const syncProductToAirtable = async (productId) => {
    const config = getConfig();
    if (!config) return; // Airtable non configuré, on ignore silencieusement

    try {
        const product = await _deps.produit(productId);
        if (!product) return;

        const tables = creerTables(config, { reprises: 2 });
        const rapport = nouveauRapport({ declencheur: 'produit' });
        const nomParBoutique = await resoudreNomsBoutiques([product]);

        await upsertUn(tables.produits, construireChamps(product, nomBoutiqueDe(product, nomParBoutique)), rapport);
        await syncVariantes(tables, [product], nomParBoutique, rapport).catch((e) => noterErreur('variantes', e));
    } catch (error) {
        noterErreur('produit', error);
    }
};

// Plusieurs produits d'un coup (après une commande qui touche plusieurs
// articles). Met aussi à jour les ventes du mois en cours. Fire-and-forget.
export const syncManyProductsToAirtable = async (productIds) => {
    const config = getConfig();
    if (!config || !productIds?.length) return;

    try {
        const ids = [...new Set(productIds.map((id) => id.toString()))];
        const products = await _deps.produitsParIds(ids);
        if (products.length === 0) return;

        const tables = creerTables(config, { reprises: 2 });
        const rapport = nouveauRapport({ declencheur: 'commande' });
        const nomParBoutique = await resoudreNomsBoutiques(products);

        await upsertTout(
            tables.produits,
            products.map((p) => construireChamps(p, nomBoutiqueDe(p, nomParBoutique))),
            rapport
        );
        await syncVariantes(tables, products, nomParBoutique, rapport).catch((e) => noterErreur('variantes', e));
        await mettreAJourVentesDuMois(tables, rapport, new Set(ids), products).catch((e) => noterErreur('ventes', e));
    } catch (error) {
        noterErreur('produits', error);
    }
};

// Supprime de toutes les tables les lignes d'un produit supprimé sur Ramci
// (y compris les doublons). L'historique de ventes mensuelles, lui, est conservé :
// ce sont des ventes réelles, qui ont eu lieu.
export const deleteProductFromAirtable = async (productId) => {
    const config = getConfig();
    if (!config) return;

    const tables = creerTables(config, { reprises: 2 });
    const id = productId.toString();

    try {
        const lignes = await listerLignes(tables.produits, {
            champs: [tables.produits.mergeField],
            formule: `{${tables.produits.mergeField}} = "${echapperFormule(id)}"`,
        });
        await supprimerLignes(tables.produits, lignes.map((l) => l.recordId));
    } catch (error) {
        noterErreur('suppression produit', error);
    }

    if (!tables.variantes) return;
    try {
        const lignes = await listerLignes(tables.variantes, {
            champs: [VARIANT_PRODUCT_FIELD],
            formule: `{${VARIANT_PRODUCT_FIELD}} = "${echapperFormule(id)}"`,
        });
        await supprimerLignes(tables.variantes, lignes.map((l) => l.recordId));
    } catch (error) {
        noterErreur('suppression variantes', error);
    }
};

// ---------------------------------------------------------------------------
// Resynchro complète
// ---------------------------------------------------------------------------

const executerResync = async (boutiqueId, { declencheur = 'manuel' } = {}) => {
    const config = getConfig();
    if (!config) {
        const error = new Error("Synchro Airtable non configurée (variables d'environnement manquantes).");
        error.code = 'AIRTABLE_NOT_CONFIGURED';
        throw error;
    }

    const debut = Date.now();
    const cleEtat = boutiqueId ? CLE_ETAT_BOUTIQUE : CLE_ETAT;
    const rapport = nouveauRapport({ portee: boutiqueId ? 'boutique' : 'catalogue', declencheur });
    reinitialiserColonnesIgnorees(); // une colonne ajoutée depuis la dernière fois doit être reprise en compte

    try {
        const tables = creerTables(config, { reprises: 4 });
        const products = await _deps.produits(boutiqueId ? { boutiqueId } : {});
        rapport.total = products.length;
        rapport.archives = products.filter((p) => p.isArchived).length;
        const nomParBoutique = await resoudreNomsBoutiques(products);

        // 1. Ventes, recalculées depuis les commandes (et non depuis salesCount,
        //    qui ne redescend jamais quand une commande est annulée ou retournée).
        let ventes = null;
        try {
            ventes = await calculerVentes({
                produitsParId: new Map(products.map((p) => [p._id.toString(), p])),
                filtre: boutiqueId ? { produitIds: new Set(products.map((p) => p._id.toString())) } : {},
            });
        } catch (e) {
            avertir(rapport, `Calcul des ventes impossible : ${messageErreur(e)}`);
        }

        // 2. Produits : doublons retirés, puis upsert, puis lignes obsolètes retirées.
        const maintenant = new Date();
        const table = tables.produits;
        const statsProduits = statsDe(rapport, table);
        const champs = products.map((p) => construireChamps(
            p,
            nomBoutiqueDe(p, nomParBoutique),
            ventes ? (ventes.totauxProduits.get(p._id.toString()) || { vendu: 0, ca: 0, derniere: null }) : null,
            maintenant
        ));

        const existantes = (await listerLignes(table, { champs: [table.mergeField] }))
            .map((l) => ({ ...l, cle: l.champs[table.mergeField] }));
        const plan = planifierNettoyage(existantes, {
            attendues: new Set(products.map((p) => p._id.toString())),
            supprimerHorsPortee: !boutiqueId, // limité à une boutique : on ne sait pas juger le reste
        });

        statsProduits.doublons += await supprimerLignes(table, plan.doublons);
        await upsertTout(table, champs, rapport);
        statsProduits.supprimes += await supprimerLignes(table, plan.obsoletes);

        // 3. Variantes : une erreur ici n'annule pas le reste, elle est signalée.
        try {
            await syncVariantes(tables, products, nomParBoutique, rapport, {
                listerTout: true,
                supprimerOrphelins: !boutiqueId,
            });
        } catch (e) {
            avertir(rapport, `Table Variantes : ${messageErreur(e)}`);
        }

        // 4. Ventes mensuelles (globales : jamais pour une resynchro d'une seule boutique).
        if (ventes && tables.ventes && !boutiqueId) {
            try {
                await syncVentes(tables, rapport, { lignes: ventes.lignes });
            } catch (e) {
                avertir(rapport, `Table Ventes mensuelles : ${messageErreur(e)}`);
            }
        }
    } catch (e) {
        rapport.erreur = messageErreur(e);
        await sauverReglage(cleEtat, finaliserRapport(rapport, debut));
        // « Request failed with status code 404 » n'apprend rien à personne :
        // on remonte le message d'Airtable (« NOT_FOUND : Could not find table… »).
        if (e.code === 'AIRTABLE_NOT_CONFIGURED') throw e;
        const lisible = new Error(rapport.erreur);
        lisible.code = 'AIRTABLE_ERREUR';
        lisible.cause = e;
        throw lisible;
    }

    const final = finaliserRapport(rapport, debut);
    await sauverReglage(cleEtat, final);
    return final;
};

// Un seul passage à la fois : un double clic (ou la synchro automatique qui
// tombe pendant un clic) rejoint celui déjà en cours au lieu de le doubler.
const enCours = new Map();

export const resyncAllProducts = (boutiqueId = null, options = {}) => {
    const cle = boutiqueId ? String(boutiqueId) : 'catalogue';
    if (enCours.has(cle)) return enCours.get(cle);
    const promesse = executerResync(boutiqueId, options).finally(() => enCours.delete(cle));
    enCours.set(cle, promesse);
    return promesse;
};

// ---------------------------------------------------------------------------
// Synchro automatique
//
// Filet de sécurité : une suppression, un doublon ou une ligne effacée à la
// main sont rattrapés au prochain passage, même si personne ne clique sur rien.
//   AIRTABLE_AUTO_SYNC=off          désactive
//   AIRTABLE_AUTO_SYNC_HOURS=6      fréquence (défaut : 6 h)
//
// Si l'hébergeur met le serveur en veille entre deux visites, ce minuteur ne
// tourne pas pendant la veille : le bouton manuel reste le recours.
// ---------------------------------------------------------------------------
export const demarrerSyncAutomatique = () => {
    if (process.env.AIRTABLE_AUTO_SYNC === 'off') return null;
    if (!getConfig()) return null;

    const heures = Number(process.env.AIRTABLE_AUTO_SYNC_HOURS) || 6;
    const lancer = () => {
        resyncAllProducts(null, { declencheur: 'automatique' })
            .catch((e) => console.error('❌ Synchro Airtable automatique :', messageErreur(e)));
    };

    const premier = setTimeout(lancer, 90 * 1000);
    const minuteur = setInterval(lancer, heures * 3600 * 1000);
    premier.unref?.();
    minuteur.unref?.();
    console.log(`🔄 Synchro Airtable automatique active (toutes les ${heures} h).`);
    return { arreter: () => { clearTimeout(premier); clearInterval(minuteur); } };
};

// Exposés pour les tests uniquement.
export const __interne = {
    upsertTout, upsertLot, upsertUn, listerLignes, supprimerLignes, creerTables,
    syncVentes, syncVariantes, nouveauRapport, finaliserRapport, estFatale, CLE_ETAT, CLE_ERREUR,
};