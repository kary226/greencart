import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { TrendingUp, TrendingDown, Clock, ChevronLeft, ChevronRight, RotateCcw, XCircle, ArrowRightLeft, Wallet } from 'lucide-react';
import { Page, Carte, Chargement, Vide, Bouton, fcfa } from './ui';

// Un type de mouvement = une icône et un libellé court.
// 'retour' est le seul à pouvoir passer le solde en négatif : il est en rouge.
const TYPES = {
    vente: { label: 'Vente', icone: TrendingUp, classe: 'text-ok-500 bg-ok-50' },
    liberation: { label: 'Fonds libérés', icone: ArrowRightLeft, classe: 'text-blue-600 bg-blue-50' },
    retrait: { label: 'Retrait', icone: TrendingDown, classe: 'text-ink-600 bg-ink-100' },
    ajustement: { label: 'Ajustement', icone: Clock, classe: 'text-warn-500 bg-warn-50' },
    annulation: { label: 'Commande annulée', icone: XCircle, classe: 'text-ink-500 bg-ink-100' },
    retour: { label: 'Colis retourné', icone: RotateCcw, classe: 'text-ramses-700 bg-ramses-50' },
};

const Portefeuille = () => {
    const { axios } = useAppContext();
    const [loading, setLoading] = useState(true);
    const [wallet, setWallet] = useState(null);
    const [transactions, setTransactions] = useState([]);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);

    useEffect(() => {
        (async () => {
            setLoading(true);
            try {
                const [w, t] = await Promise.all([
                    axios.get('/api/wallet/moi'),
                    axios.get(`/api/wallet/moi/transactions?page=${page}&limit=20`),
                ]);
                if (w.data.success) setWallet(w.data.wallet);
                if (t.data.success) {
                    setTransactions(t.data.transactions);
                    setTotalPages(t.data.pagination?.totalPages || 1);
                }
            } catch (error) {
                toast.error(error.response?.data?.message || error.message);
            } finally {
                setLoading(false);
            }
        })();
    }, [axios, page]);

    if (loading && !wallet) return <Chargement />;

    const negatif = (wallet?.solde ?? 0) < 0;

    return (
        <Page titre="Portefeuille">
          <div className="lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-5 lg:items-start">
            <div className="lg:sticky lg:top-20">
            <div className={`rounded-3xl text-white p-5 mb-3 ${negatif ? 'bg-ramses-800' : 'bg-ramses-600'}`}>
                <p className="text-sm text-white/75">Disponible</p>
                <p className="font-display text-[34px] leading-tight font-semibold tabular-nums mt-0.5">{fcfa(wallet?.solde)}</p>
                {negatif && <p className="text-xs text-white/80 mt-1">Négatif après un retour. Vos prochaines ventes le compensent.</p>}
                <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between gap-3">
                    <p className="text-sm text-white/75">En attente <strong className="text-white font-semibold tabular-nums ml-1">{fcfa(wallet?.soldeEnAttente)}</strong></p>
                    <Link to="/commercant/retraits" className="shrink-0 inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-white !text-ramses-700 hover:!text-ramses-800 text-sm font-semibold active:scale-[0.98] transition">
                        <Wallet size={16} /> Retirer
                    </Link>
                </div>
            </div>
            <p className="text-xs text-ink-400 mb-4 px-1">L'argent en attente devient disponible quand RAMCI valide la commande.</p>
            </div>

            <Carte className="overflow-hidden">
                <h2 className="px-4 pt-4 pb-2 text-sm font-semibold">Historique</h2>
                {transactions.length === 0 ? (
                    <Vide icone={Wallet} titre="Aucun mouvement" />
                ) : (
                    <ul className="divide-y divide-ink-100">
                        {transactions.map((tx) => {
                            const cfg = TYPES[tx.type] || TYPES.ajustement;
                            const Icone = cfg.icone;
                            return (
                                <li key={tx._id} className="px-4 py-3 flex items-center gap-3">
                                    <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${cfg.classe}`}><Icone size={16} /></span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-medium">{cfg.label}</p>
                                        <p className="text-xs text-ink-400 truncate">
                                            {new Date(tx.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                                            {tx.description ? ` · ${tx.description}` : ''}
                                        </p>
                                    </div>
                                    <p className={`text-sm font-semibold tabular-nums shrink-0 ${tx.type === 'retour' ? 'text-ramses-600' : tx.montant > 0 ? 'text-ok-500' : 'text-ink-700'}`}>
                                        {tx.montant > 0 ? '+' : ''}{Math.round(tx.montant).toLocaleString('fr-FR')}
                                    </p>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {totalPages > 1 && (
                    <div className="px-4 py-3 border-t border-ink-100 flex items-center justify-between">
                        <Bouton variante="contour" className="h-9 w-9 !px-0" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label="Page précédente"><ChevronLeft size={16} /></Bouton>
                        <span className="text-xs text-ink-400">{page} / {totalPages}</span>
                        <Bouton variante="contour" className="h-9 w-9 !px-0" disabled={page === totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} aria-label="Page suivante"><ChevronRight size={16} /></Bouton>
                    </div>
                )}
            </Carte>
          </div>
        </Page>
    );
};

export default Portefeuille;