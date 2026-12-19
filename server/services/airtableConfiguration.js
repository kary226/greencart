import axios from 'axios';
import { TABLES, planifierColonnes, definitionColonne } from './airtableSchema.js';

// ---------------------------------------------------------------------------
// Installation : crée dans Airtable les colonnes (et la table « Ventes
// mensuelles ») qui manquent, d'après la description de airtableSchema.js.
//
//   · par défaut c'est un ESSAI À BLANC : on lit, on compare, on n'écrit rien ;
//   · avec `appliquer`, on crée ce qui manque. On ne modifie, ne renomme et ne
//     supprime JAMAIS une colonne existante.
//
// Il faut pour cela un jeton Airtable qui a, en plus des droits actuels, les
// permissions « schema.bases:read » (lire la structure) et « schema.bases:write »
// (la modifier). Sans elles, l'outil le dit et fournit la liste à créer à la main.
// ---------------------------------------------------------------------------

const API_URL_DEFAUT = 'https://api.airtable.com/v0';
const pause = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

const messageAirtable = (e) => {
    const err = e?.response?.data?.error;
    if (err) return typeof err === 'string' ? err : `${err.type || 'ERREUR'} : ${err.message || ''}`.trim();
    return e?.message || String(e);
};

const ordre = ['produits', 'variantes', 'ventes'];

export const libelleType = (col) => {
    switch (col.type) {
        case 'singleLineText': return 'Texte court';
        case 'number': return 'Nombre';
        case 'checkbox': return 'Case à cocher';
        case 'date': return 'Date';
        case 'dateTime': return 'Date et heure (fuseau UTC)';
        case 'url': return 'URL';
        case 'singleSelect': return `Liste à choix unique (${(col.choix || []).join(' / ')})`;
        default: return col.type;
    }
};

/** Liste des colonnes à créer à la main, pour une table. */
export const checklistManuelle = (cleTable) =>
    TABLES[cleTable].colonnes.map((col) => ({ nom: col.nom, type: libelleType(col) }));

export const configurerAirtable = async ({
    token, baseId, tableIds = {}, appliquer = false,
    apiUrl = API_URL_DEFAUT, pauseMs = 250,
}) => {
    const http = axios.create({
        baseURL: apiUrl,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        timeout: 20000,
    });

    let meta;
    try {
        ({ data: meta } = await http.get(`/meta/bases/${baseId}/tables`));
    } catch (e) {
        const statut = e.response?.status;
        const erreur = new Error(
            statut === 401 || statut === 403 || statut === 404
                ? "Le jeton Airtable n'a pas le droit de lire la structure de la base (permission « schema.bases:read » manquante)."
                : `Lecture de la structure impossible : ${messageAirtable(e)}`
        );
        erreur.code = statut === 401 || statut === 403 || statut === 404 ? 'META_NON_AUTORISEE' : 'META_ERREUR';
        throw erreur;
    }

    const parId = new Map((meta.tables || []).map((t) => [t.id, t]));
    const resultat = { tables: [], tableVentesCreee: null };

    for (const cle of ordre) {
        const spec = TABLES[cle];
        const id = tableIds[cle] || null;
        const entree = {
            cle, libelle: spec.libelle, id, existe: false,
            presentes: 0, manquantes: [], incompatibles: [], creees: [], echecs: [], note: null,
        };

        if (!id) {
            if (cle === 'produits') {
                entree.note = "Identifiant de la table « Produits » absent (AIRTABLE_TABLE_ID).";
            } else if (cle === 'variantes') {
                entree.note = 'Table non configurée (facultative) : ignorée.';
            } else {
                // Ventes mensuelles : on peut la créer entièrement.
                entree.manquantes = spec.colonnes.map((c) => c.nom);
                entree.note = appliquer
                    ? null
                    : `Table « ${spec.nomParDefaut} » à créer : ${spec.colonnes.length} colonnes.`;
                if (appliquer) {
                    try {
                        const { data } = await http.post(`/meta/bases/${baseId}/tables`, {
                            name: spec.nomParDefaut,
                            description: 'Ventes par mois et par produit — alimentée automatiquement par Ramci.',
                            fields: spec.colonnes.map(definitionColonne),
                        });
                        entree.id = data.id;
                        entree.existe = true;
                        entree.creees = [...entree.manquantes];
                        entree.manquantes = [];
                        resultat.tableVentesCreee = { id: data.id, nom: data.name };
                    } catch (e) {
                        entree.echecs.push({ nom: spec.nomParDefaut, message: messageAirtable(e) });
                    }
                }
            }
            resultat.tables.push(entree);
            continue;
        }

        const tableMeta = parId.get(id);
        if (!tableMeta) {
            entree.note = `Table introuvable dans la base (identifiant ${id}).`;
            resultat.tables.push(entree);
            continue;
        }

        entree.existe = true;
        const plan = planifierColonnes(tableMeta, spec);
        entree.presentes = plan.presentes;
        entree.manquantes = plan.manquantes.map((c) => c.nom);
        entree.incompatibles = plan.incompatibles;

        if (appliquer) {
            for (const col of plan.manquantes) {
                try {
                    await http.post(`/meta/bases/${baseId}/tables/${id}/fields`, definitionColonne(col));
                    entree.creees.push(col.nom);
                } catch (e) {
                    const statut = e.response?.status;
                    entree.echecs.push({
                        nom: col.nom,
                        message: statut === 403 || statut === 401
                            ? "droit « schema.bases:write » manquant sur le jeton"
                            : messageAirtable(e),
                    });
                    if (statut === 403 || statut === 401) break; // inutile d'insister colonne par colonne
                }
                await pause(pauseMs);
            }
            entree.manquantes = entree.manquantes.filter((nom) => !entree.creees.includes(nom));
        }
        resultat.tables.push(entree);
    }
    return resultat;
};