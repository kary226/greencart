import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { ChevronRight, ClipboardCheck, Boxes, BellRing } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Page, Carte, Chargement, GardeBoutique, Pastille, fcfa, nombre } from './ui';

// Accueil : l'argent, ce qui demande une action, puis les quantités.
// Jamais de prix de vente.

const STATS_VIDES = { vendus7j: 0, vendus30j: 0, aConfirmer: 0, articlesEnLigne: 0, enRupture: 0, stockBas: 0 };

const Dashboard = () => {
    const { axios } = useAppContext();
    const ctx = useOutletContext();
    const { moi, boutique, notifs } = ctx;

    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState(STATS_VIDES);
    const [ventesParJour, setVentesParJour] = useState([]);
    const [topProduits, setTopProduits] = useState([]);
    const [alertes, setAlertes] = useState([]);
    const [wallet, setWallet] = useState(null);

    useEffect(() => {
        if (!boutique) { setLoading(false); return; }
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
                } else toast.error(data.message);
            } catch (error) {
                toast.error(error.response?.data?.message || error.message);
            } finally {
                setLoading(false);
            }
        })();
    }, [axios, boutique]);

    const graphique = useMemo(
        () => ventesParJour.map((v) => ({
            label: new Date(`${v.jour}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short' }),
            quantite: v.quantite,
        })),
        [ventesParJour]
    );

    return (
        <GardeBoutique ctx={ctx}>
            {loading ? <Chargement /> : (
                <Page titre={`Bonjour ${moi?.nom?.split(' ')[0] || ''}`}>
                  <div className="lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-5 lg:items-start">
                   <div>
                    {/* Le chiffre qui compte : l'argent. */}
                    <Link to="/commercant/portefeuille" className="block rounded-3xl bg-ramses-600 !text-white hover:!text-white p-5 mb-3 active:scale-[0.99] transition">
                        <p className="text-sm text-white/75">Disponible</p>
                        <p className="font-display text-[34px] leading-tight font-semibold tabular-nums mt-0.5">{fcfa(wallet?.solde)}</p>
                        <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between text-sm">
                            <span className="text-white/75">En attente <strong className="text-white font-semibold tabular-nums ml-1">{fcfa(wallet?.soldeEnAttente)}</strong></span>
                            <span className="inline-flex items-center gap-0.5 font-medium">Retirer <ChevronRight size={16} /></span>
                        </div>
                    </Link>

                    {notifs && notifs.permission !== 'granted' && (
                        <Link to="/commercant/notifications" className="mb-3 flex items-center gap-3 rounded-2xl bg-white border border-ink-200/80 px-4 py-3.5 !text-ink-900">
                            <BellRing size={20} className="text-ramses-600 shrink-0" />
                            <p className="flex-1 text-sm font-medium">Recevoir mes commandes en direct</p>
                            <ChevronRight size={16} className="text-ink-400" />
                        </Link>
                    )}

                    {stats.aConfirmer > 0 && (
                        <Link to="/commercant/commandes" className="mb-3 flex items-center gap-3 !text-ink-900 rounded-2xl bg-warn-50 border border-warn-500/25 px-4 py-3.5">
                            <ClipboardCheck size={20} className="text-warn-500 shrink-0" />
                            <p className="flex-1 text-sm font-medium text-ink-900">
                                {stats.aConfirmer} commande{stats.aConfirmer > 1 ? 's' : ''} à confirmer
                            </p>
                            <ChevronRight size={16} className="text-ink-400" />
                        </Link>
                    )}

                    <Carte className="grid grid-cols-3 divide-x divide-ink-100 mb-3">
                        {[
                            { v: stats.vendus7j, l: 'vendus en 7 j' },
                            { v: stats.vendus30j, l: 'vendus en 30 j' },
                            { v: stats.articlesEnLigne, l: 'en ligne' },
                        ].map((s) => (
                            <div key={s.l} className="py-4 text-center">
                                <p className="text-2xl font-semibold tabular-nums">{nombre(s.v)}</p>
                                <p className="text-xs text-ink-400 mt-0.5">{s.l}</p>
                            </div>
                        ))}
                    </Carte>

                   </div>
                   <div>
                    <Carte className="p-4 mb-3">
                        <div className="flex items-baseline justify-between mb-2">
                            <h2 className="text-sm font-semibold">Ventes des 7 derniers jours</h2>
                        </div>
                        <div className="h-36">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={graphique} margin={{ top: 4, right: 0, left: -28, bottom: 0 }}>
                                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8A8A93' }} axisLine={false} tickLine={false} />
                                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8A8A93' }} axisLine={false} tickLine={false} />
                                    <Tooltip cursor={{ fill: '#F7F7F8' }} formatter={(v) => [`${v} article${v > 1 ? 's' : ''}`, 'Vendus']} />
                                    <Bar dataKey="quantite" fill="#E31E24" radius={[6, 6, 0, 0]} maxBarSize={32} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </Carte>

                    <Carte className="mb-3">
                        <div className="px-4 pt-4 pb-2 flex items-center justify-between">
                            <h2 className="text-sm font-semibold">Stock à surveiller</h2>
                            <Link to="/commercant/produits" className="text-[13px] font-medium !text-ramses-700">Mes articles</Link>
                        </div>
                        {alertes.length === 0 ? (
                            <p className="px-4 pb-4 text-[13px] text-ink-400 flex items-center gap-2"><Boxes size={15} /> Rien à signaler.</p>
                        ) : (
                            <ul className="divide-y divide-ink-100">
                                {alertes.map((a) => (
                                    <li key={a._id} className="px-4 py-2.5 flex items-center gap-3">
                                        <span className="w-10 h-10 rounded-lg bg-ink-50 overflow-hidden shrink-0">
                                            {a.image && <img src={getPresetImageUrl(a.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />}
                                        </span>
                                        <span className="flex-1 min-w-0 text-sm truncate">{a.nom}</span>
                                        <Pastille ton={a.stock === 0 ? 'rouge' : 'warn'}>{a.stock === 0 ? 'Rupture' : `Reste ${a.stock}`}</Pastille>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Carte>

                    {topProduits.length > 0 && (
                        <Carte>
                            <h2 className="px-4 pt-4 pb-2 text-sm font-semibold">Les plus vendus</h2>
                            <ul className="divide-y divide-ink-100">
                                {topProduits.map((p, i) => (
                                    <li key={`${p.nom}-${i}`} className="px-4 py-2.5 flex items-center gap-3">
                                        <span className="w-10 h-10 rounded-lg bg-ink-50 overflow-hidden shrink-0">
                                            {p.image && <img src={getPresetImageUrl(p.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />}
                                        </span>
                                        <span className="flex-1 min-w-0 text-sm truncate">{p.nom}</span>
                                        <span className="text-sm font-semibold tabular-nums">{p.quantite}</span>
                                    </li>
                                ))}
                            </ul>
                        </Carte>
                    )}
                   </div>
                  </div>
                </Page>
            )}
        </GardeBoutique>
    );
};

export default Dashboard;