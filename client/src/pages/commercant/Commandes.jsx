import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { Search, Loader2, ShoppingBag, ChevronDown, PackageCheck } from 'lucide-react';
import { Page, Carte, Chargement, GardeBoutique, Pastille, Vide, Bouton, Feuille, classeChamp, fcfa } from './ui';

// Badge : mêmes tons que le tableau de bord (statutCommercant côté serveur
// fournit déjà 'action' / 'attente' / 'succes' / 'neutre'), pour que le
// même statut se lise pareil partout dans l'espace commerçant.
const TONS = { action: 'rouge', attente: 'warn', succes: 'ok', neutre: 'gris' };

const ONGLETS = [
    { key: 'toutes', label: 'Toutes' },
    { key: 'a_confirmer', label: 'À confirmer' },
    { key: 'en_cours', label: 'En cours' },
    { key: 'livrees', label: 'Livrées' },
    { key: 'terminees', label: 'Annulées' },
];

// Regroupe les 6 clés de statut serveur (a_confirmer, confirmee, validee,
// livree, annulee, retournee) en catégories d'onglet lisibles.
const appartientOnglet = (cle, onglet) => {
    if (onglet === 'toutes') return true;
    if (onglet === 'a_confirmer') return cle === 'a_confirmer';
    if (onglet === 'en_cours') return cle === 'confirmee' || cle === 'validee';
    if (onglet === 'livrees') return cle === 'livree';
    if (onglet === 'terminees') return cle === 'annulee' || cle === 'retournee';
    return true;
};

const CommandeCard = ({ order, onConfirmer, confirmationEnCours }) => {
    const [ouverte, setOuverte] = useState(false);
    const [signalement, setSignalement] = useState(false);
    const [coches, setCoches] = useState([]);
    // Quantité disponible par article coché (0 = aucun).
    const [dispo, setDispo] = useState({});
    const ton = TONS[order.statut?.ton] || 'gris';
    const peutConfirmer = order.statut?.cle === 'a_confirmer';
    const enCours = confirmationEnCours === order._id;
    const articles = order.articles || [];

    const basculer = (i) => setCoches((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]));
    const envoyerSignalement = async () => {
        // Le serveur attend les numéros d'articles (à partir de 1).
        const partielles = {};
        coches.forEach((i) => {
            if (dispo[i] > 0) partielles[String(articles[i].itemId)] = dispo[i];
        });
        await onConfirmer(order, coches.map((i) => i + 1), partielles);
        setSignalement(false);
        setCoches([]);
        setDispo({});
    };

    return (
        <Carte className="overflow-hidden">
            <button
                type="button" onClick={() => setOuverte((o) => !o)} aria-expanded={ouverte}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-ink-50/60 transition"
            >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">#{order.reference}</p>
                        <Pastille ton={ton}>{order.statut?.libelle || '—'}</Pastille>
                    </div>
                    <p className="text-xs text-ink-400 mt-1">
                        {new Date(order.dateCommande).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                        {' · '}{order.quantiteTotale} article{order.quantiteTotale > 1 ? 's' : ''}
                    </p>
                </div>
                {order.montantReverse > 0 && (
                    <span className="text-sm font-semibold tabular-nums shrink-0">{fcfa(order.montantReverse)}</span>
                )}
                <ChevronDown size={16} className={`text-ink-400 transition-transform shrink-0 ${ouverte ? 'rotate-180' : ''}`} />
            </button>

            {ouverte && (
                <div className="border-t border-ink-100 px-4 py-3.5 grid gap-3.5">
                    <ul className="grid gap-3">
                        {articles.map((item, idx) => (
                            <li key={idx} className="flex items-center gap-3">
                                <span className="w-11 h-11 rounded-lg bg-ink-50 overflow-hidden shrink-0">
                                    {item.image && <img src={getPresetImageUrl(item.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm truncate">{item.nom || 'Article supprimé'}</p>
                                    <p className="text-xs text-ink-400 truncate">
                                        {[item.couleur, item.taille].filter(Boolean).join(' / ') || 'Standard'}
                                        {item.availabilityStatus === 'unavailable' && ' · Indisponible'}
                                    </p>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-sm font-semibold">× {item.quantite}</p>
                                    {item.montantReverse > 0 && <p className="text-[11px] text-ink-500 tabular-nums">{fcfa(item.montantReverse)}</p>}
                                </div>
                            </li>
                        ))}
                    </ul>

                    {peutConfirmer && (
                        <div className="grid gap-2">
                            <Bouton onClick={() => onConfirmer(order, [])} disabled={enCours}>
                                {enCours ? <Loader2 size={16} className="animate-spin" /> : <PackageCheck size={16} />}
                                Tout est disponible
                            </Bouton>
                            <Bouton variante="danger" onClick={() => setSignalement(true)} disabled={enCours}>
                                Un article manque
                            </Bouton>
                        </div>
                    )}
                    {order.statut?.cle === 'confirmee' && (
                        <p className="text-[13px] text-warn-500">Confirmée. En attente de validation RAMCI.</p>
                    )}
                    {order.statut?.cle === 'retournee' && (
                        <p className={`text-[13px] ${order.retourEtat === 'endommage' ? 'text-ramses-700' : 'text-ok-500'}`}>
                            {order.retourEtat === 'endommage' ? 'Colis revenu endommagé : stock non réintégré.' : 'Colis revenu en bon état : stock réintégré.'}
                            {order.retourNote && <span className="block text-ink-400 mt-0.5">« {order.retourNote} »</span>}
                        </p>
                    )}
                </div>
            )}

            {signalement && (
                <Feuille
                    titre="Quels articles manquent ?" onClose={() => setSignalement(false)}
                    pied={(
                        <div className="flex gap-2">
                            <Bouton variante="doux" onClick={() => setSignalement(false)}>Annuler</Bouton>
                            <Bouton className="flex-1" disabled={coches.length === 0 || enCours} onClick={envoyerSignalement}>
                                {enCours && <Loader2 size={16} className="animate-spin" />} Confirmer
                            </Bouton>
                        </div>
                    )}
                >
                    <ul className="grid gap-1">
                        {articles.map((item, idx) => (
                            <li key={idx}>
                                <label className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-ink-50 cursor-pointer">
                                    <input type="checkbox" checked={coches.includes(idx)} onChange={() => basculer(idx)} className="w-4 h-4 rounded accent-ramses-600" />
                                    <span className="flex-1 min-w-0 text-sm truncate">{item.nom || 'Article'}</span>
                                    <span className="text-xs text-ink-400">× {item.quantite}</span>
                                </label>
                                {coches.includes(idx) && item.quantite > 1 && (
                                    <label className="flex items-center justify-between gap-3 pl-9 pr-2 pb-2 text-[13px] text-ink-600">
                                        Combien en avez-vous ?
                                        <select
                                            value={dispo[idx] || 0}
                                            onChange={(e) => setDispo((d) => ({ ...d, [idx]: Number(e.target.value) }))}
                                            className="rounded-lg border border-ink-100 px-3 py-1.5"
                                        >
                                            {Array.from({ length: item.quantite }, (_, n) => (
                                                <option key={n} value={n}>{n} sur {item.quantite}</option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                            </li>
                        ))}
                    </ul>
                </Feuille>
            )}
        </Carte>
    );
};

const Commandes = () => {
    const { axios } = useAppContext();
    const ctx = useOutletContext();
    const { boutique } = ctx;

    const [loading, setLoading] = useState(true);
    const [orders, setOrders] = useState([]);
    const [onglet, setOnglet] = useState('toutes');
    const [recherche, setRecherche] = useState('');
    const [nbAffiches, setNbAffiches] = useState(20);
    const [confirmationEnCours, setConfirmationEnCours] = useState(null);

    const charger = async () => {
        setLoading(true);
        try {
            const { data } = await axios.get('/api/commercant/commandes');
            if (data.success) {
                setOrders(data.commandes || []);
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!boutique) { setLoading(false); return; }
        charger();
    }, [axios, boutique]);

    const confirmer = async (order, indisponibles = [], quantitesDisponibles = {}) => {
        setConfirmationEnCours(order._id);
        try {
            const ids = (order.articles || []).map(a => String(a.itemId));
            const unavailable = indisponibles.map(Number).map(i => ids[i - 1]).filter(Boolean);
            const available = ids.filter(id => !unavailable.includes(id));
            const { data } = await axios.post('/api/order/commercant/disponibilite', {
                orderId: order._id, availableItemIds: available, unavailableItemIds: unavailable,
                quantitesDisponibles,
                reason: unavailable.length ? 'Article déclaré indisponible par le commerçant' : ''
            });
            if (data.success) { toast.success(data.message); charger(); } else toast.error(data.message);
        } catch (error) { toast.error(error.response?.data?.message || error.message); }
        finally { setConfirmationEnCours(null); }
    };

    const filtrees = useMemo(() => {
        const terme = recherche.trim().toLowerCase();
        return orders.filter((o) => {
            if (!appartientOnglet(o.statut?.cle, onglet)) return false;
            if (!terme) return true;
            return o.reference.toLowerCase().includes(terme);
        });
    }, [orders, onglet, recherche]);

    const compteurs = useMemo(() => {
        const c = { toutes: orders.length, a_confirmer: 0, en_cours: 0, livrees: 0, terminees: 0 };
        orders.forEach((o) => {
            const cle = o.statut?.cle;
            if (cle === 'a_confirmer') c.a_confirmer += 1;
            else if (cle === 'confirmee' || cle === 'validee') c.en_cours += 1;
            else if (cle === 'livree') c.livrees += 1;
            else c.terminees += 1;
        });
        return c;
    }, [orders]);

    return (
        <GardeBoutique ctx={ctx}>
            <Page titre="Commandes">
                <div className="relative mb-3">
                    <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
                    <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="N° de commande" className={`${classeChamp} pl-10`} />
                </div>

                <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-3 rs-scroll">
                    {ONGLETS.map((o) => (
                        <button
                            key={o.key} onClick={() => { setOnglet(o.key); setNbAffiches(20); }}
                            className={`shrink-0 h-9 px-3.5 rounded-full text-[13px] font-medium transition ${
                                onglet === o.key ? 'bg-ink-900 text-white' : 'bg-white border border-ink-200 text-ink-600'
                            }`}
                        >
                            {o.label}{compteurs[o.key] > 0 && <span className="opacity-60 ml-1 tabular-nums">{compteurs[o.key]}</span>}
                        </button>
                    ))}
                </div>

                {loading ? <Chargement /> : filtrees.length === 0 ? (
                    <Carte><Vide icone={ShoppingBag} titre="Aucune commande" texte={orders.length === 0 ? 'Elles apparaîtront ici.' : 'Essayez un autre filtre.'} /></Carte>
                ) : (
                    <>
                        <div className="grid gap-2.5 lg:grid-cols-2 items-start">
                            {filtrees.slice(0, nbAffiches).map((order) => (
                                <CommandeCard key={order._id} order={order} onConfirmer={confirmer} confirmationEnCours={confirmationEnCours} />
                            ))}
                        </div>
                        {filtrees.length > nbAffiches && (
                            <Bouton variante="contour" className="w-full mt-4" onClick={() => setNbAffiches((n) => n + 20)}>
                                Voir plus ({filtrees.length - nbAffiches})
                            </Bouton>
                        )}
                    </>
                )}
            </Page>
        </GardeBoutique>
    );
};

export default Commandes;