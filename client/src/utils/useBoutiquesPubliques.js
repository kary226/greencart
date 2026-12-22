import { useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';

// Liste légère des boutiques visibles ({ _id, nom, logo }), partagée par tous
// les composants de la page.
//
// Sert à la mention « Vendu par … » sur les cartes article : le catalogue ne
// transporte que l'identifiant de la boutique, et charger son nom pour chaque
// carte (ou le faire transiter dans chaque article) alourdirait inutilement
// les listes. Une seule requête, mise en cache 5 minutes, suffit pour toute
// la grille.

const DUREE_CACHE_MS = 5 * 60 * 1000;

let cache = null;          // Map<string, { _id, nom, logo }>
let cacheLe = 0;           // horodatage du dernier chargement réussi
let enCours = null;        // promesse partagée : une seule requête à la fois

const cacheValide = () => cache && Date.now() - cacheLe < DUREE_CACHE_MS;

export const useBoutiquesPubliques = () => {
    const { axios } = useAppContext();
    const [boutiques, setBoutiques] = useState(() => (cacheValide() ? cache : null));

    useEffect(() => {
        if (cacheValide()) {
            setBoutiques(cache);
            return undefined;
        }

        let annule = false;

        if (!enCours) {
            enCours = axios
                .get('/api/commercant/boutiques-publiques')
                .then(({ data }) => {
                    if (!data.success) return null;
                    cache = new Map((data.boutiques || []).map((b) => [String(b._id), b]));
                    cacheLe = Date.now();
                    return cache;
                })
                .catch(() => null) // la mention est un confort : jamais bloquante
                .finally(() => { enCours = null; });
        }

        enCours.then((resultat) => {
            if (!annule && resultat) setBoutiques(resultat);
        });

        return () => { annule = true; };
    }, [axios]);

    return boutiques;
};

export default useBoutiquesPubliques;