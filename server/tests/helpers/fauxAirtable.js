// Faux serveur Airtable, en mémoire, pour tester la synchro sans réseau ni compte.
// Il reproduit les comportements qui comptent :
//   · upsert (création / mise à jour / refus si deux lignes correspondent) ;
//   · colonne inconnue -> 422 UNKNOWN_FIELD_NAME ;
//   · valeur refusée    -> 422 INVALID_VALUE_FOR_COLUMN ;
//   · pagination, filtre « {Colonne} = "valeur" », suppression par lot ;
//   · limite de débit (429) simulée ;
//   · API « meta » (lecture des colonnes, création de colonnes et de table).
import http from 'node:http';

export const demarrerFauxAirtable = async ({ baseId = 'appTEST', tables: definitions }) => {
    // definitions : { tblId: { nom, cle, colonnes:[...], valideurs:{ colonne: (v)=>bool } } }
    const etat = {};
    const meta = {};
    let compteur = 0;
    let horloge = Date.UTC(2026, 0, 1);
    const requetes = [];
    const reglages = { limite429: 0 };

    const nouvelId = () => `rec${String(++compteur).padStart(6, '0')}`;
    const prochaineDate = () => new Date((horloge += 1000)).toISOString();

    for (const [id, def] of Object.entries(definitions)) {
        etat[id] = [];
        meta[id] = {
            id, name: def.nom || id,
            fields: (def.colonnes || []).map((nom, i) => ({ id: `fld${id}${i}`, name: nom, type: (def.types || {})[nom] || 'singleLineText' })),
        };
    }

    const lire = (req) => new Promise((resolve) => {
        let corps = '';
        req.on('data', (c) => { corps += c; });
        req.on('end', () => resolve(corps ? JSON.parse(corps) : {}));
    });
    const repondre = (res, statut, corps, entetes = {}) => {
        res.writeHead(statut, { 'Content-Type': 'application/json', ...entetes });
        res.end(JSON.stringify(corps));
    };
    const erreur = (res, statut, type, message) => repondre(res, statut, { error: { type, message } });

    const filtrer = (lignes, formule) => {
        if (!formule) return lignes;
        const paires = [...formule.matchAll(/\{([^}]+)\}\s*=\s*"((?:[^"\\]|\\.)*)"/g)]
            .map((m) => [m[1], m[2].replace(/\\(["\\])/g, '$1')]);
        return lignes.filter((r) => paires.some(([champ, valeur]) => r.fields[champ] === valeur));
    };

    const serveur = http.createServer(async (req, res) => {
        const url = new URL(req.url, 'http://local');
        const morceaux = url.pathname.split('/').filter(Boolean); // v0, base, table[, ...]
        const corps = ['PATCH', 'POST'].includes(req.method) ? await lire(req) : null;
        requetes.push({ methode: req.method, chemin: url.pathname, requete: url.search, corps });

        if (reglages.limite429 > 0) {
            reglages.limite429 -= 1;
            return repondre(res, 429, { error: { type: 'RATE_LIMIT_REACHED', message: 'Trop de requêtes' } }, { 'Retry-After': '0' });
        }

        // ----- API « meta » ------------------------------------------------
        if (morceaux[1] === 'meta') {
            // /v0/meta/bases/:base/tables[/:table/fields]
            if (req.method === 'GET' && morceaux[4] === 'tables' && !morceaux[5]) {
                if (reglages.refuserMeta) return erreur(res, 403, 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND', 'Not authorized');
                return repondre(res, 200, { tables: Object.values(meta) });
            }
            if (req.method === 'POST' && morceaux[6] === 'fields') {
                if (reglages.refuserMeta || reglages.refuserEcritureMeta) return erreur(res, 403, 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND', 'Not authorized');
                const t = meta[morceaux[5]];
                if (!t) return erreur(res, 404, 'NOT_FOUND', 'table');
                if (t.fields.some((f) => f.name === corps.name)) return erreur(res, 422, 'DUPLICATE_OR_EMPTY_FIELD_NAME', 'exists');
                const champ = { id: `fld${++compteur}`, name: corps.name, type: corps.type, options: corps.options };
                t.fields.push(champ);
                return repondre(res, 200, champ);
            }
            if (req.method === 'POST' && morceaux[4] === 'tables' && !morceaux[5]) {
                if (reglages.refuserMeta || reglages.refuserEcritureMeta) return erreur(res, 403, 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND', 'Not authorized');
                const id = `tblNEW${++compteur}`;
                meta[id] = { id, name: corps.name, fields: (corps.fields || []).map((f, i) => ({ id: `fld${id}${i}`, name: f.name, type: f.type, options: f.options })) };
                etat[id] = [];
                definitions[id] = { nom: corps.name, cle: corps.fields?.[0]?.name, colonnes: meta[id].fields.map((f) => f.name) };
                return repondre(res, 200, meta[id]);
            }
            return erreur(res, 404, 'NOT_FOUND', 'route meta');
        }

        // ----- Données : /v0/:base/:table ----------------------------------
        const tableId = morceaux[2];
        const lignes = etat[tableId];
        const def = definitions[tableId];
        if (!lignes) return erreur(res, 404, 'NOT_FOUND', 'Could not find table');

        if (req.method === 'GET') {
            const pageSize = Number(url.searchParams.get('pageSize') || 100);
            const debut = Number(url.searchParams.get('offset') || 0);
            const champs = url.searchParams.getAll('fields[]');
            const toutes = filtrer(lignes, url.searchParams.get('filterByFormula'));
            const page = toutes.slice(debut, debut + pageSize);
            const records = page.map((r) => ({
                id: r.id, createdTime: r.createdTime,
                fields: champs.length ? Object.fromEntries(Object.entries(r.fields).filter(([k]) => champs.includes(k))) : r.fields,
            }));
            const suite = debut + pageSize < toutes.length ? { offset: String(debut + pageSize) } : {};
            return repondre(res, 200, { records, ...suite });
        }

        if (req.method === 'PATCH') {
            const cle = corps.performUpsert?.fieldsToMergeOn?.[0];
            const colonnes = new Set(def.colonnes);
            for (const { fields } of corps.records) {
                for (const [nom, valeur] of Object.entries(fields)) {
                    if (!colonnes.has(nom)) return erreur(res, 422, 'UNKNOWN_FIELD_NAME', `Unknown field name: "${nom}"`);
                    const valide = def.valideurs?.[nom];
                    if (valide && valeur !== null && !valide(valeur)) {
                        return erreur(res, 422, 'INVALID_VALUE_FOR_COLUMN', `Field "${nom}" cannot accept the provided value.`);
                    }
                }
                if (!cle || fields[cle] === undefined) return erreur(res, 422, 'INVALID_REQUEST_BODY', 'merge field missing');
                if (lignes.filter((r) => r.fields[cle] === fields[cle]).length > 1) {
                    return erreur(res, 422, 'INVALID_REQUEST_BODY', 'Could not perform upsert: more than one record matches');
                }
            }
            const crees = []; const misAJour = []; const records = [];
            for (const { fields } of corps.records) {
                let ligne = lignes.find((r) => r.fields[cle] === fields[cle]);
                if (ligne) { misAJour.push(ligne.id); } else {
                    ligne = { id: nouvelId(), createdTime: prochaineDate(), fields: {} };
                    lignes.push(ligne); crees.push(ligne.id);
                }
                for (const [nom, valeur] of Object.entries(fields)) {
                    if (valeur === null) delete ligne.fields[nom]; else ligne.fields[nom] = valeur;
                }
                records.push({ id: ligne.id, fields: ligne.fields });
            }
            return repondre(res, 200, { records, createdRecords: crees, updatedRecords: misAJour });
        }

        if (req.method === 'DELETE') {
            const ids = url.searchParams.getAll('records[]');
            const inconnus = ids.filter((id) => !lignes.some((r) => r.id === id));
            if (inconnus.length) return erreur(res, 404, 'MODEL_ID_NOT_FOUND', `Record ID ${inconnus[0]} does not exist`);
            ids.forEach((id) => lignes.splice(lignes.findIndex((r) => r.id === id), 1));
            return repondre(res, 200, { records: ids.map((id) => ({ id, deleted: true })) });
        }

        return erreur(res, 405, 'METHOD_NOT_ALLOWED', req.method);
    });

    await new Promise((resolve) => serveur.listen(0, '127.0.0.1', resolve));
    const port = serveur.address().port;

    const aide = {
        url: `http://127.0.0.1:${port}/v0`,
        baseId,
        requetes,
        reglages,
        // Données en lecture
        lignes: (tableId) => etat[tableId],
        parCle: (tableId, cle, valeur) => etat[tableId].filter((r) => r.fields[cle] === valeur),
        // Mise en place d'un état de départ (comme si l'utilisateur avait manipulé Airtable)
        ajouter: (tableId, fields, createdTime) => {
            const ligne = { id: nouvelId(), createdTime: createdTime || prochaineDate(), fields: { ...fields } };
            etat[tableId].push(ligne);
            return ligne;
        },
        retirerLigne: (tableId, recordId) => {
            const i = etat[tableId].findIndex((r) => r.id === recordId);
            if (i >= 0) etat[tableId].splice(i, 1);
        },
        meta: (tableId) => meta[tableId],
        compter: (methode) => requetes.filter((r) => r.methode === methode).length,
        arreter: () => new Promise((resolve) => serveur.close(resolve)),
    };
    return aide;
};