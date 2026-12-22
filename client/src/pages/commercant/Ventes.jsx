import React, { useState, useEffect } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import BoutiqueIndisponible from './BoutiqueIndisponible';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { Loader2, ShoppingBag, Wallet, ChevronRight } from 'lucide-react';

// Mes ventes — les articles que le commerçant a vendus, regroupés par article
// (et par variante), avec la quantité et ce que cela lui rapporte.
//
// Le montant affiché est ce qui lui est REVERSÉ (le prix d'achat de ses
// articles), jamais le prix payé par le client.

const Ventes = () => {
    const { axios } = useAppContext();
    const { boutique, boutiqueEnCours, erreurBoutique, rechargerBoutique } = useOutletContext();

    const [loading, setLoading] = useState(true);
    const [articles, setArticles] = useState([]);
    const [quantiteTotale, setQuantiteTotale] = useState(0);
    const [montantTotal, setMontantTotal] = useState(0);

    useEffect(() => {
        if (!boutique) { setLoading(false); return; }
        (async () => {
            setLoading(true);
            try {
                const { data } = await axios.get('/api/commercant/ventes');
                if (data.success) {
                    setArticles(data.articles || []);
                    setQuantiteTotale(data.quantiteTotale || 0);
                    setMontantTotal(data.montantTotal || 0);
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

    if (loading || boutiqueEnCours) {
        return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-ramses-600" size={28} /></div>;
    }
    if (!boutique) {
        return <div className="py-16 px-4"><BoutiqueIndisponible erreur={erreurBoutique} onRetry={rechargerBoutique} /></div>;
    }

    return (
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
            <h1 className="font-display text-2xl font-semibold text-ink-900">Mes ventes</h1>
            <p className="text-sm text-ink-500 mt-1 mb-6">Les articles de votre boutique vendus sur le site.</p>

            <div className="grid grid-cols-2 gap-3 mb-6">
                <div className="bg-white rounded-2xl border border-ink-200 p-4">
                    <p className="text-[11px] text-ink-400 uppercase tracking-wide">Articles vendus</p>
                    <p className="text-2xl font-bold text-ink-900 mt-1">{quantiteTotale}</p>
                </div>
                <div className="bg-white rounded-2xl border border-ink-200 p-4">
                    <p className="text-[11px] text-ink-400 uppercase tracking-wide">Total à vous reverser</p>
                    <p className="text-2xl font-bold text-ink-900 mt-1">{montantTotal.toLocaleString('fr-FR')} <span className="text-sm font-medium text-ink-400">FCFA</span></p>
                </div>
            </div>

            <Link
                to="/commercant/portefeuille"
                className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-3.5 hover:bg-ink-50 transition"
            >
                <span className="flex items-center gap-3 text-sm text-ink-700">
                    <Wallet size={18} className="text-ramses-600" />
                    Voir mon portefeuille et demander un retrait
                </span>
                <ChevronRight size={16} className="text-ink-400" />
            </Link>

            {articles.length === 0 ? (
                <div className="bg-white rounded-2xl border border-ink-200 p-14 text-center">
                    <ShoppingBag className="mx-auto text-ink-300 mb-3" size={40} />
                    <h3 className="text-base font-medium text-ink-800">Aucune vente pour le moment</h3>
                    <p className="text-sm text-ink-400 mt-1">Les articles vendus apparaîtront ici.</p>
                </div>
            ) : (
                <div className="bg-white rounded-2xl border border-ink-200 divide-y divide-ink-100 overflow-hidden">
                    {articles.map((a, idx) => (
                        <div key={`${a.nom}-${a.couleur}-${a.taille}-${idx}`} className="px-4 py-3.5 flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl bg-ink-50 border border-ink-100 overflow-hidden shrink-0">
                                {a.image && <img src={getPresetImageUrl(a.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-ink-800 truncate">{a.nom}</p>
                                <p className="text-xs text-ink-400 truncate">
                                    {[a.couleur, a.taille].filter(Boolean).join(' / ') || 'Standard'}
                                    {' · '}dernière vente le {new Date(a.derniereVente).toLocaleDateString('fr-FR')}
                                </p>
                            </div>
                            <div className="text-right shrink-0">
                                <p className="text-sm font-semibold text-ink-900">{a.quantite} vendu{a.quantite > 1 ? 's' : ''}</p>
                                <p className="text-xs text-ink-500">{a.montantReverse.toLocaleString('fr-FR')} FCFA</p>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default Ventes;