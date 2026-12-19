// ---------------------------------------------------------------------------
// Description des colonnes attendues dans Airtable — UNE seule source.
//
// Elle sert à trois choses :
//   · l'outil d'installation (scripts/airtableSetup.js) crée les colonnes
//     qui manquent à partir de cette liste ;
//   · les tests vérifient que la synchro n'envoie JAMAIS une colonne qui
//     n'est pas déclarée ici (sinon on l'oublierait dans l'installation) ;
//   · vous, pour savoir quoi créer à la main si vous préférez.
//
// Une colonne absente d'Airtable n'empêche jamais la synchro de tourner : elle
// est simplement ignorée, et signalée dans le rapport.
// ---------------------------------------------------------------------------

const texte = (nom) => ({ nom, type: 'singleLineText' });
const nombre = (nom, precision = 0) => ({ nom, type: 'number', precision });
const case_ = (nom) => ({ nom, type: 'checkbox' });
const date = (nom) => ({ nom, type: 'date' });
const dateHeure = (nom) => ({ nom, type: 'dateTime' });
const choix = (nom, options) => ({ nom, type: 'singleSelect', choix: options });

export const TYPES_PRODUIT = ['Simple', 'Tailles', 'Options', 'Couleurs', 'Couleurs × tailles'];
export const STATUTS_PRODUIT = ['Actif', 'Rupture de stock', 'Archivé'];
export const ORIGINES = ['Plateforme', 'Commerçant'];

export const TABLES = {
    produits: {
        libelle: 'Produits',
        cle: 'ID Ramci',
        colonnes: [
            texte('Nom'),
            texte('Code produit'),
            { nom: 'Lien supplémentaire', type: 'url' },
            // — Prix
            nombre("Prix d'achat"),
            nombre('Prix de vente'),
            nombre('Prix barré'),
            nombre('Prix min'),
            nombre('Prix max'),
            nombre('Marge estimée'),
            // — Stock
            nombre('Quantité restante'),
            case_('En stock'),
            case_('Stock faible'),
            nombre('Valeur du stock (achat)'),
            nombre('Valeur du stock (vente)'),
            // — Type de produit et variantes
            choix('Type de produit', TYPES_PRODUIT),
            nombre('Nombre de variantes'),
            texte('Tailles'),
            texte('Options'),
            texte('Couleurs'),
            texte('Catégories'),
            // — Situation du produit
            choix('Statut', STATUTS_PRODUIT),
            case_('Archivé'),
            date("Date d'archivage"),
            texte('Boutique'),
            choix('Origine', ORIGINES),
            case_('Retour possible'),
            // — Dates (pour trier et regrouper par mois)
            date("Date d'ajout"),
            texte("Mois d'ajout"),
            texte("Mois d'ajout (libellé)"),
            nombre("Année d'ajout"),
            dateHeure('Dernière modification'),
            // — Ventes
            nombre('Quantité vendue'),
            nombre('Vendu net'),
            nombre("Chiffre d'affaires net"),
            date('Dernière vente'),
            // — Technique
            texte('ID Ramci'),
            dateHeure('Dernière synchro'),
        ],
    },

    variantes: {
        libelle: 'Variantes',
        cle: 'ID Variante',
        colonnes: [
            texte('Produit'),
            texte('Code produit'),
            texte('Couleur'),
            texte('Taille / Variante'),
            nombre('Stock'),
            nombre('Prix de vente'),
            nombre('Prix barré'),
            texte('Boutique'),
            case_('Archivé'),
            texte('ID Produit'),
            texte('ID Variante'),
            dateHeure('Dernière synchro'),
        ],
    },

    ventes: {
        libelle: 'Ventes mensuelles',
        cle: 'ID Mois-Produit',
        nomParDefaut: 'Ventes mensuelles',
        colonnes: [
            // La première colonne est le champ principal de la table.
            texte('ID Mois-Produit'),
            texte('Mois'),
            texte('Mois (libellé)'),
            nombre('Année'),
            texte('Produit'),
            texte('Code produit'),
            texte('Boutique'),
            nombre('Quantité vendue'),
            nombre('Quantité retournée'),
            nombre("Chiffre d'affaires"),
            nombre("Coût d'achat"),
            nombre('Marge estimée'),
            nombre('Nombre de commandes'),
            dateHeure('Dernière synchro'),
        ],
    },
};

// Types de colonnes calculées : Airtable refuse qu'on y écrive une valeur.
const TYPES_CALCULES = new Set([
    'formula', 'rollup', 'count', 'lookup', 'multipleLookupValues',
    'createdTime', 'lastModifiedTime', 'createdBy', 'lastModifiedBy',
    'autoNumber', 'button',
]);

/**
 * Compare la description d'une table réelle (API « meta » d'Airtable) à la
 * liste attendue.
 *   · manquantes    : colonnes à créer ;
 *   · incompatibles : colonnes qui existent mais sont calculées — la synchro
 *                     ne pourra pas y écrire (Airtable refuse), il faut les
 *                     transformer en colonnes normales.
 * Fonction pure : aucun accès réseau.
 */
export const planifierColonnes = (tableMeta, specTable) => {
    const existantes = new Map((tableMeta?.fields || []).map((f) => [f.name, f]));
    const manquantes = [];
    const incompatibles = [];
    for (const col of specTable.colonnes) {
        const reelle = existantes.get(col.nom);
        if (!reelle) { manquantes.push(col); continue; }
        if (TYPES_CALCULES.has(reelle.type)) incompatibles.push({ nom: col.nom, type: reelle.type });
    }
    return { manquantes, incompatibles, presentes: specTable.colonnes.length - manquantes.length };
};

/** Options exigées par l'API Airtable pour créer une colonne de ce type. */
export const optionsCreation = (col) => {
    switch (col.type) {
        case 'number': return { precision: col.precision ?? 0 };
        case 'checkbox': return { icon: 'check', color: 'greenBright' };
        case 'date': return { dateFormat: { name: 'iso' } };
        case 'dateTime': return { dateFormat: { name: 'iso' }, timeFormat: { name: '24hour' }, timeZone: 'utc' };
        case 'singleSelect': return { choices: (col.choix || []).map((name) => ({ name })) };
        default: return undefined;
    }
};

export const definitionColonne = (col) => {
    const options = optionsCreation(col);
    return options ? { name: col.nom, type: col.type, options } : { name: col.nom, type: col.type };
};