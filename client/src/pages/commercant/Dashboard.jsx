import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import BoutiqueIndisponible from './BoutiqueIndisponible';
import {
    Package, ShoppingBag, Loader2, Boxes, AlertTriangle, Trophy, ChevronRight, TrendingUp, ClipboardCheck, Wallet,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

// Tableau de bord commerçant — EN QUANTITÉS UNIQUEMENT.
//
// Le commerçant ne voit jamais le prix de vente au client. Il voit ses
// quantités vendues, ce qui lui reste en stock, et son argent (solde
// disponible / en attente = ce qui lui est reversé).

const STATS_VIDES = {
    vendusTotal: 0, vendus7j: 0, vendus30j: 0, aConfirmer: 0, commandes: 0,
    articlesEnLigne: 0, enRupture: 0, stockBas: 0, retiresDeLaVente: 0,
};

const Dashboard = () => {
    const { axios } = useAppContext();
    const { moi, boutique, boutiqueEnCours, erreurBoutique, rechargerBoutique } = useOutletContext();

    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState(STATS_VIDES);
    const [ventesParJour, setVentesParJour] = useState([]);
    const [topProduits, setTopProduits] = useState([]);
    const [alertes, setAlertes] = useState([]);
    const [wallet, setWallet] = useState(null);

    useEffect(() => {
        if (!boutique) { setLoading(false); return; }

        // Le solde est un confort : s'il échoue, le reste du tableau s'affiche.
        axios.get('/api/wallet/moi')
            .then(({ data }) => { if (data.success) setWallet(data.wallet); })
            .catch(() => {});

        (async () => {
            setLoading(true);
            try {
                const { data } = await axios.get('/api/commercant/tableau-de-bord');
                if (data.success) {
                    setStats({ ...STATS_VIDES, ...data.stats });
                    setVentesParJour(data.ventesParJour || []);
                    setTopProduits(data.topProduits || []);
                    setAlertes(data.alertes || []);
                } else {
                    toast.error(data.message);
                }
            } catch (error) {
                toast.error(error.response?.data?.message || error.message);
            } finally {
                setLoading(false);
            }
        })();
    }, [axios, boutique]);

    const donneesGraphique = useMemo(
        () => ventesParJour.map((v) => ({
            label: new Date(`${v.jour}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short' }),
            quantite: v.quantite,
        })),
        [ventesParJour]
    );

    if (loading || boutiqueEnCours) {
        return (
            <div className="flex items-center justify-center py-24">
                <Loader2 className="animate-spin text-ramses-600" size={32} />
            </div>
        );
    }

    if (!boutique) {
        return (
            <div className="py-16 px-4">
                <BoutiqueIndisponible erreur={erreurBoutique} onRetry={rechargerBoutique} />
            </div>
        );
    }

    const aSurveiller = stats.enRupture + stats.stockBas;

    const cartes = [
        { titre: 'Vendus (30 jours)', valeur: stats.vendus30j, detail: 'articles', icone: TrendingUp, accent: 'text-ramses-600 bg-ramses-50' },
        { titre: 'Vendus (7 jours)', valeur: stats.vendus7j, detail: 'articles', icone: ShoppingBag, accent: 'text-info-500 bg-ink-50' },
        { titre: 'À confirmer', valeur: stats.aConfirmer, detail: stats.aConfirmer > 1 ? 'commandes' : 'commande', icone: ClipboardCheck, accent: 'text-warn-500 bg-warn-50' },
        { titre: 'Stock à surveiller', valeur: aSurveiller, detail: aSurveiller > 1 ? 'articles' : 'article', icone: Boxes, accent: 'text-ramses-600 bg-ramses-50' },
    ];

    return (
        <div className="bg-ink-50 min-h-screen">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">

                <div className="mb-5">
                    <h1 className="font-display text-2xl font-semibold text-ink-900">Tableau de bord</h1>
                    <p className="text-sm text-ink-500 mt-0.5">
                        Bonjour {moi?.nom?.split(' ')[0] || ''}, voici l'état de votre boutique.
                    </p>
                </div>

                {/* Commandes en attente : la seule chose qui demande une action
                    immédiate, donc la première chose qu'on voit. */}
                {stats.aConfirmer > 0 && (
                    <Link
                        to="/commercant/commandes"
                        className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-ramses-200 bg-ramses-50 px-4 py-3.5 hover:bg-ramses-100 transition"
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <ClipboardCheck size={20} className="text-ramses-600 shrink-0" />
                            <p className="text-sm font-medium text-ramses-900">
                                {stats.aConfirmer} commande{stats.aConfirmer > 1 ? 's' : ''} en attente de votre confirmation
                            </p>
                        </div>
                        <span className="text-xs font-semibold text-ramses-700 flex items-center gap-1 shrink-0">
                            Confirmer <ChevronRight size={14} />
                        </span>
                    </Link>
                )}

                {wallet && (
                    <Link
                        to="/commercant/portefeuille"
                        className="mb-5 grid grid-cols-2 gap-3 rounded-2xl bg-gradient-to-br from-ramses-600 to-ramses-800 p-5 hover:opacity-95 transition"
                    >
                        <div>
                            <p className="text-[11px] text-white/70 uppercase tracking-wide flex items-center gap-1.5"><Wallet size={13} /> Disponible</p>
                            <p className="text-2xl font-bold text-white mt-1">{(wallet.solde ?? 0).toLocaleString('fr-FR')} <span className="text-sm font-medium text-white/70">FCFA</span></p>
                            <p className="text-[11px] text-white/70 mt-1">Retirable maintenant</p>
                        </div>
                        <div>
                            <p className="text-[11px] text-white/70 uppercase tracking-wide">En attente</p>
                            <p className="text-2xl font-bold text-white mt-1">{(wallet.soldeEnAttente ?? 0).toLocaleString('fr-FR')} <span className="text-sm font-medium text-white/70">FCFA</span></p>
                            <p className="text-[11px] text-white/70 mt-1">Débloqué à la validation</p>
                        </div>
                    </Link>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                    {cartes.map((c) => {
                        const Icone = c.icone;
                        return (
                            <div key={c.titre} className="bg-white rounded-2xl p-4 border border-ink-200">
                                <div className="flex items-start justify-between gap-2">
                                    <p className="text-[11px] text-ink-400 uppercase tracking-wide leading-tight">{c.titre}</p>
                                    <div className={`p-2 rounded-xl shrink-0 ${c.accent}`}><Icone size={16} /></div>
                                </div>
                                <p className="text-2xl font-bold text-ink-900 mt-1">{c.valeur}</p>
                                <p className="text-xs text-ink-400">{c.detail}</p>
                            </div>
                        );
                    })}
                </div>

                {/* Rappel du principe de fonctionnement : c'est le même stock que
                    celui de la boutique physique. */}
                <div className="mb-5 rounded-2xl border border-ink-200 bg-white px-4 py-3.5 flex items-start sm:items-center justify-between gap-3 flex-col sm:flex-row">
                    <div className="flex items-start gap-3">
                        <Package size={20} className="text-ramses-600 shrink-0 mt-0.5" />
                        <p className="text-sm text-ink-600">
                            <span className="font-medium text-ink-800">Vous avez vendu un article en boutique ?</span>{' '}
                            Mettez vos quantités à jour pour qu'aucun client ne commande un article qui n'est plus disponible.
                        </p>
                    </div>
                    <Link
                        to="/commercant/produits"
                        className="shrink-0 bg-ramses-600 text-white px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-ramses-700 transition"
                    >
                        Mettre à jour mon stock
                    </Link>
                </div>

                <div className="grid lg:grid-cols-3 gap-5 mb-5">
                    <div className="lg:col-span-2 bg-white rounded-2xl border border-ink-200 p-5">
                        <div className="flex items-center justify-between mb-1">
                            <h2 className="font-semibold text-ink-900">Articles vendus par jour</h2>
                            <span className="text-xs text-ink-400">7 derniers jours</span>
                        </div>
                        <p className="text-xs text-ink-400 mb-4">
                            {stats.vendusTotal} article{stats.vendusTotal > 1 ? 's' : ''} vendu{stats.vendusTotal > 1 ? 's' : ''} depuis l'ouverture de la boutique
                        </p>
                        <div className="h-44">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={donneesGraphique} margin={{ top: 5, right: 8, left: -24, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EDEDEF" />
                                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8A8A93' }} axisLine={false} tickLine={false} />
                                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8A8A93' }} axisLine={false} tickLine={false} />
                                    <Tooltip
                                        cursor={{ fill: '#F7F7F8' }}
                                        formatter={(v) => [`${v} article${v > 1 ? 's' : ''}`, 'Vendus']}
                                    />
                                    <Bar dataKey="quantite" fill="#E31E24" radius={[6, 6, 0, 0]} maxBarSize={36} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-ink-200 p-5">
                        <h2 className="font-semibold text-ink-900 mb-4 flex items-center gap-2">
                            <Trophy size={16} className="text-warn-500" /> Les plus vendus
                        </h2>
                        {topProduits.length === 0 ? (
                            <p className="text-sm text-ink-400 py-6 text-center">Pas encore de ventes</p>
                        ) : (
                            <div className="space-y-3.5">
                                {topProduits.map((p, idx) => (
                                    <div key={`${p.nom}-${idx}`} className="flex items-center gap-3">
                                        <span className={`w-5 text-xs font-bold ${idx === 0 ? 'text-warn-500' : 'text-ink-400'}`}>{idx + 1}</span>
                                        <div className="w-10 h-10 rounded-full bg-ink-50 overflow-hidden shrink-0 border border-ink-200">
                                            {p.image && (
                                                <img src={getPresetImageUrl(p.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm font-medium text-ink-800 truncate">{p.nom}</p>
                                            <p className="text-xs text-ink-400">{p.quantite} vendu{p.quantite > 1 ? 's' : ''}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Alertes de stock */}
                <div className="bg-white rounded-2xl border border-ink-200 overflow-hidden">
                    <div className="px-5 py-4 border-b border-ink-100 flex items-center justify-between gap-3">
                        <h2 className="font-semibold text-ink-900 flex items-center gap-2">
                            <AlertTriangle size={16} className="text-warn-500" /> Stock à surveiller
                        </h2>
                        <Link to="/commercant/produits" className="text-xs text-ramses-600 hover:text-ramses-700 font-medium flex items-center gap-1">
                            Gérer mes articles <ChevronRight size={14} />
                        </Link>
                    </div>
                    {alertes.length === 0 ? (
                        <div className="p-8 text-center text-sm text-ink-400">
                            Tout va bien : aucun de vos articles n'est en rupture ni presque épuisé.
                        </div>
                    ) : (
                        <div className="divide-y divide-ink-100">
                            {alertes.map((a) => (
                                <div key={a._id} className="px-5 py-3 flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-ink-50 overflow-hidden shrink-0 border border-ink-100">
                                        {a.image && (
                                            <img src={getPresetImageUrl(a.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />
                                        )}
                                    </div>
                                    <p className="text-sm text-ink-800 truncate flex-1">{a.nom}</p>
                                    <span className={`text-[11px] px-2.5 py-1 rounded-full font-medium shrink-0 ${
                                        a.stock === 0 ? 'bg-ramses-100 text-ramses-700' : 'bg-warn-50 text-warn-500'
                                    }`}>
                                        {a.stock === 0 ? 'Rupture' : `Plus que ${a.stock}`}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <p className="mt-6 text-center text-[11px] text-ink-400">
                    {boutique?.nom} · {stats.articlesEnLigne} article{stats.articlesEnLigne > 1 ? 's' : ''} en ligne
                    {stats.retiresDeLaVente > 0 && ` · ${stats.retiresDeLaVente} retiré${stats.retiresDeLaVente > 1 ? 's' : ''} de la vente`}
                </p>
            </div>
        </div>
    );
};

export default Dashboard;