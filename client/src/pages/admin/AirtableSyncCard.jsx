import React, { useCallback, useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { RefreshCw, Loader2, AlertTriangle, CheckCircle2, Table2 } from 'lucide-react';

// Carte « Synchronisation Airtable » (page Paramètres).
//
// Montre le dernier passage de synchro (manuel ou automatique), ce qu'il a
// changé, et surtout ce qui ne va pas : colonnes absentes d'Airtable, produits
// en échec, dernière erreur d'une synchro « à chaud ». Avant, ces erreurs
// n'apparaissaient nulle part, d'où des tableaux qui « ne se mettaient plus à
// jour » sans que personne ne sache pourquoi.

const DECLENCHEURS = {
    manuel: 'à la demande',
    automatique: 'automatique',
};

const formaterDate = (valeur) => {
    if (!valeur) return '';
    const d = new Date(valeur);
    return Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
};

const formaterDuree = (ms) => {
    if (!ms && ms !== 0) return '';
    return ms < 1000 ? `${ms} ms` : `${Math.round(ms / 100) / 10} s`;
};

const Ligne = ({ libelle, valeur }) => (
    <div className="flex items-center justify-between gap-3 text-sm py-1.5">
        <span className="text-gray-500">{libelle}</span>
        <span className="font-medium text-gray-900 text-right">{valeur}</span>
    </div>
);

const AirtableSyncCard = () => {
    const { axios } = useAppContext();
    const [rapport, setRapport] = useState(null);
    const [erreurChaud, setErreurChaud] = useState(null);
    const [chargement, setChargement] = useState(true);
    const [enCours, setEnCours] = useState(false);

    const charger = useCallback(async () => {
        try {
            const [etat, erreur] = await Promise.all([
                axios.get('/api/setting/airtableSyncStatus').catch(() => null),
                axios.get('/api/setting/airtableSyncErreur').catch(() => null),
            ]);
            // « Paramètre non trouvé » = jamais synchronisé : ce n'est pas une erreur.
            if (etat?.data?.success) setRapport(etat.data.data);
            if (erreur?.data?.success) setErreurChaud(erreur.data.data);
        } finally {
            setChargement(false);
        }
    }, [axios]);

    useEffect(() => { charger(); }, [charger]);

    const synchroniser = async () => {
        setEnCours(true);
        try {
            const { data } = await axios.post('/api/product/sync-airtable');
            if (data.success) {
                toast.success(data.message);
                if (data.rapport) setRapport(data.rapport);
            } else {
                toast.error(data.message || 'La synchronisation a échoué');
            }
        } catch (error) {
            const message = error.response?.data?.message || error.message;
            toast.error(message);
            // Le serveur garde la trace de l'échec : on la relit.
            charger();
        } finally {
            setEnCours(false);
        }
    };

    const tables = rapport?.tables ? Object.entries(rapport.tables) : [];
    const manquantes = rapport?.champsIgnores || [];
    const echecs = rapport?.echecs || [];
    const avertissements = rapport?.avertissements || [];

    return (
        <div className="bg-white rounded-2xl border border-gray-200 p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                    <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                        <Table2 size={18} /> Synchronisation Airtable
                    </h2>
                    <p className="text-sm text-gray-500 mt-1">
                        Le tableau Airtable est mis à jour automatiquement toutes les quelques heures.
                        Ce bouton lance une vérification complète tout de suite : il ajoute les produits
                        manquants, retire ceux qui n'existent plus et les doublons, et reflète les produits archivés.
                    </p>
                </div>
                <button
                    onClick={synchroniser}
                    disabled={enCours}
                    className="shrink-0 flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-xl text-sm font-medium hover:bg-red-600 transition disabled:opacity-50"
                >
                    {enCours ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                    {enCours ? 'Synchronisation…' : 'Synchroniser'}
                </button>
            </div>

            {chargement ? (
                <div className="flex items-center gap-2 text-sm text-gray-400 py-2">
                    <Loader2 size={16} className="animate-spin" /> Chargement…
                </div>
            ) : !rapport ? (
                <p className="text-sm text-gray-500 bg-gray-50 rounded-xl p-4">
                    Aucune synchronisation complète enregistrée pour l'instant. Cliquez sur « Synchroniser ».
                </p>
            ) : (
                <div className="space-y-4">
                    {rapport.erreur ? (
                        <div className="flex gap-3 bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm">
                            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                            <div>
                                <p className="font-medium">Le dernier passage a échoué</p>
                                <p className="mt-1 break-words">{rapport.erreur}</p>
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2 text-sm text-emerald-700">
                            <CheckCircle2 size={16} />
                            Dernier passage réussi · {formaterDate(rapport.date)}
                            {' '}({DECLENCHEURS[rapport.declencheur] || rapport.declencheur})
                        </div>
                    )}

                    <div className="divide-y divide-gray-100 rounded-xl border border-gray-100 px-4">
                        <Ligne libelle="Produits vérifiés" valeur={rapport.total} />
                        <Ligne libelle="Dont archivés" valeur={rapport.archives} />
                        {tables.map(([nom, t]) => {
                            const retirees = (t.supprimes || 0) + (t.doublons || 0);
                            return (
                                <Ligne
                                    key={nom}
                                    libelle={nom}
                                    valeur={`${t.crees || 0} ajoutée(s) · ${t.misAJour || 0} à jour · ${retirees} retirée(s)${t.echecs ? ` · ${t.echecs} en échec` : ''}`}
                                />
                            );
                        })}
                        <Ligne libelle="Durée" valeur={formaterDuree(rapport.dureeMs)} />
                    </div>

                    {manquantes.length > 0 && (
                        <div className="flex gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-sm">
                            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                            <div>
                                <p className="font-medium">
                                    {manquantes.length} colonne(s) absente(s) d'Airtable : ces informations ne sont pas envoyées
                                </p>
                                <p className="mt-1 break-words">{manquantes.join(' · ')}</p>
                                <p className="mt-2 text-xs">
                                    Pour les créer automatiquement : <code className="bg-amber-100 px-1 rounded">node scripts/airtableSetup.js --appliquer</code> (dossier server).
                                </p>
                            </div>
                        </div>
                    )}

                    {echecs.length > 0 && (
                        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm">
                            <p className="font-medium">{echecs.length} produit(s) n'ont pas pu être synchronisés</p>
                            <ul className="mt-2 space-y-1 text-xs list-disc pl-4">
                                {echecs.slice(0, 10).map((e, i) => (
                                    <li key={i} className="break-words">{e.table} · {e.cle} : {e.message}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {avertissements.length > 0 && (
                        <details className="text-sm text-gray-600">
                            <summary className="cursor-pointer font-medium text-gray-700">
                                {avertissements.length} avertissement(s)
                            </summary>
                            <ul className="mt-2 space-y-1 text-xs list-disc pl-4">
                                {avertissements.map((a, i) => <li key={i} className="break-words">{a}</li>)}
                            </ul>
                        </details>
                    )}
                </div>
            )}

            {erreurChaud && (
                <div className="mt-4 flex gap-3 bg-gray-50 border border-gray-200 text-gray-700 rounded-xl p-4 text-sm">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5 text-gray-400" />
                    <div>
                        <p className="font-medium">
                            Dernière erreur d'une mise à jour automatique ({erreurChaud.source}) · {formaterDate(erreurChaud.date)}
                        </p>
                        <p className="mt-1 break-words text-xs">{erreurChaud.message}</p>
                        <p className="mt-1 text-xs text-gray-500">
                            Le bouton « Synchroniser » rattrape ce genre d'erreur.
                        </p>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AirtableSyncCard;