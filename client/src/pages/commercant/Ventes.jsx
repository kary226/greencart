import React, { useState, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { ShoppingBag, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { Page, Carte, GardeBoutique, Vide, fcfa, nombre } from './ui';

// Mes ventes : les articles vendus, avec un calendrier pour retrouver un jour
// ou une période. Le montant affiché est ce qui est REVERSÉ au commerçant
// (prix d'achat), jamais le prix payé par le client.

const pad = (n) => String(n).padStart(2, '0');
const cleJour = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const depuisCle = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const decaler = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
const JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const Calendrier = ({ mois, setMois, jours, du, au, onChoisir }) => {
    const aujourdhui = cleJour(new Date());
    const premier = new Date(mois.getFullYear(), mois.getMonth(), 1);
    const decalage = (premier.getDay() + 6) % 7; // lundi en premier
    const nbJours = new Date(mois.getFullYear(), mois.getMonth() + 1, 0).getDate();
    const cases = [...Array(decalage).fill(null), ...Array.from({ length: nbJours }, (_, i) => cleJour(new Date(mois.getFullYear(), mois.getMonth(), i + 1)))];
    const titre = premier.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    const estDernierMois = mois.getFullYear() === new Date().getFullYear() && mois.getMonth() === new Date().getMonth();

    return (
        <div>
            <div className="flex items-center justify-between mb-2">
                <button onClick={() => setMois(new Date(mois.getFullYear(), mois.getMonth() - 1, 1))} className="w-9 h-9 rounded-xl hover:bg-ink-100 grid place-items-center" aria-label="Mois précédent"><ChevronLeft size={18} /></button>
                <p className="text-sm font-semibold capitalize">{titre}</p>
                <button onClick={() => setMois(new Date(mois.getFullYear(), mois.getMonth() + 1, 1))} disabled={estDernierMois} className="w-9 h-9 rounded-xl hover:bg-ink-100 grid place-items-center disabled:opacity-30" aria-label="Mois suivant"><ChevronRight size={18} /></button>
            </div>
            <div className="grid grid-cols-7 text-center text-[11px] text-ink-400 mb-1">
                {JOURS.map((j, i) => <span key={i}>{j}</span>)}
            </div>
            <div className="grid grid-cols-7 gap-y-1">
                {cases.map((k, i) => {
                    if (!k) return <span key={`v${i}`} />;
                    const dedans = du && au && k >= du && k <= au;
                    const borne = k === du || k === au;
                    const qte = jours.get(k);
                    const futur = k > aujourdhui;
                    return (
                        <button
                            key={k} onClick={() => onChoisir(k)} disabled={futur}
                            className={`relative h-10 text-sm transition ${
                                borne ? 'bg-ramses-600 text-white font-semibold rounded-xl'
                                    : dedans ? 'bg-ramses-50 text-ramses-800'
                                    : 'rounded-xl hover:bg-ink-100'
                            } ${futur ? 'text-ink-300' : ''} ${k === aujourdhui && !borne ? 'font-semibold text-ramses-700' : ''}`}
                            aria-label={`${depuisCle(k).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}${qte ? `, ${qte} vendu${qte > 1 ? 's' : ''}` : ''}`}
                        >
                            {Number(k.slice(8))}
                            {qte ? <span className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full ${borne ? 'bg-white' : 'bg-ramses-600'}`} /> : null}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

const Ventes = () => {
    const { axios } = useAppContext();
    const ctx = useOutletContext();
    const { boutique } = ctx;

    const [loading, setLoading] = useState(true);
    const [articles, setArticles] = useState([]);
    const [quantiteTotale, setQuantiteTotale] = useState(0);
    const [montantTotal, setMontantTotal] = useState(0);
    const [jours, setJours] = useState(new Map());

    const [du, setDu] = useState(null);
    const [au, setAu] = useState(null);
    const [mois, setMois] = useState(() => new Date());
    const [calendrierOuvert, setCalendrierOuvert] = useState(false);

    useEffect(() => {
        if (!boutique) { setLoading(false); return; }
        (async () => {
            setLoading(true);
            try {
                const params = new URLSearchParams();
                if (du) params.append('du', du);
                if (du) params.append('au', au || du);
                const { data } = await axios.get(`/api/commercant/ventes?${params.toString()}`);
                if (data.success) {
                    setArticles(data.articles || []);
                    setQuantiteTotale(data.quantiteTotale || 0);
                    setMontantTotal(data.montantTotal || 0);
                    setJours(new Map((data.jours || []).map((j) => [j.jour, j.quantite])));
                } else toast.error(data.message);
            } catch (error) {
                toast.error(error.response?.data?.message || error.message);
            } finally {
                setLoading(false);
            }
        })();
    }, [axios, boutique, du, au]);

    // 1er toucher : un jour. 2e toucher plus tard : une période.
    const choisirJour = (k) => {
        if (du && !au) {
            if (k < du) { setDu(k); setAu(null); } else setAu(k);
        } else { setDu(k); setAu(null); }
    };
    // Un seul jour touché = ce jour-là.
    const finEffective = au || du;

    const raccourci = (nbJours) => {
        const fin = new Date();
        setDu(nbJours === 0 ? null : cleJour(decaler(fin, -(nbJours - 1))));
        setAu(nbJours === 0 ? null : cleJour(fin));
        setMois(new Date());
    };
    const aujourdhui = cleJour(new Date());
    const actif = (n) => {
        if (n === 0) return !du;
        return du === cleJour(decaler(new Date(), -(n - 1))) && finEffective === aujourdhui;
    };

    const libellePeriode = useMemo(() => {
        if (!du) return 'Toutes les ventes';
        const f = (k) => depuisCle(k).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
        return !au || au === du ? f(du) : `${f(du)} au ${f(au)}`;
    }, [du, au]);

    return (
        <GardeBoutique ctx={ctx}>
            <Page titre="Ventes">
                <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-5 lg:items-start">
                <div className="lg:sticky lg:top-20">
                <div className="flex items-center gap-2 overflow-x-auto -mx-4 px-4 lg:mx-0 lg:px-0 lg:flex-wrap lg:overflow-visible pb-3 rs-scroll">
                    {[{ n: 0, l: 'Tout' }, { n: 1, l: "Aujourd'hui" }, { n: 7, l: '7 jours' }, { n: 30, l: '30 jours' }].map(({ n, l }) => (
                        <button key={n} onClick={() => raccourci(n)}
                            className={`shrink-0 h-9 px-3.5 rounded-full text-[13px] font-medium transition ${actif(n) ? 'bg-ink-900 text-white' : 'bg-white border border-ink-200 text-ink-600'}`}>
                            {l}
                        </button>
                    ))}
                    <button onClick={() => setCalendrierOuvert((o) => !o)} aria-expanded={calendrierOuvert}
                        className={`lg:hidden shrink-0 h-9 px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 transition ${calendrierOuvert ? 'bg-ramses-600 text-white' : 'bg-white border border-ink-200 text-ink-600'}`}>
                        <CalendarDays size={15} /> Calendrier
                    </button>
                </div>

                {(
                    <Carte className={`p-3 mb-3 ${calendrierOuvert ? '' : 'hidden'} lg:block`}>
                        <Calendrier
                            mois={mois} setMois={setMois} jours={jours}
                            du={du} au={finEffective} onChoisir={choisirJour}
                        />
                        <p className="text-[11px] text-ink-400 mt-2 text-center">Touchez un jour, puis un second pour une période.</p>
                    </Carte>
                )}

                <Carte className="grid grid-cols-2 divide-x divide-ink-100 mb-3">
                    <div className="px-4 py-3.5">
                        <p className="text-xs text-ink-400">{libellePeriode}</p>
                        <p className="text-2xl font-semibold tabular-nums mt-0.5">{nombre(quantiteTotale)} <span className="text-sm font-normal text-ink-400">vendu{quantiteTotale > 1 ? 's' : ''}</span></p>
                    </div>
                    <div className="px-4 py-3.5">
                        <p className="text-xs text-ink-400">À vous reverser</p>
                        <p className="text-2xl font-semibold tabular-nums mt-0.5">{fcfa(montantTotal)}</p>
                    </div>
                </Carte>

                </div>
                <div>
                {loading ? (
                    <div className="py-16 text-center text-sm text-ink-400">Chargement…</div>
                ) : articles.length === 0 ? (
                    <Carte><Vide icone={ShoppingBag} titre="Aucune vente" texte={du ? 'Rien sur cette période.' : 'Les ventes apparaîtront ici.'} /></Carte>
                ) : (
                    <Carte className="divide-y divide-ink-100 overflow-hidden">
                        {articles.map((a, idx) => (
                            <div key={`${a.nom}-${a.couleur}-${a.taille}-${idx}`} className="px-4 py-3 flex items-center gap-3">
                                <span className="w-12 h-12 rounded-xl bg-ink-50 overflow-hidden shrink-0">
                                    {a.image && <img src={getPresetImageUrl(a.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium truncate">{a.nom}</p>
                                    <p className="text-xs text-ink-400 truncate">
                                        {[a.couleur, a.taille].filter(Boolean).join(' / ') || 'Standard'}
                                        {' · '}{new Date(a.derniereVente).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                                    </p>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-sm font-semibold tabular-nums">× {a.quantite}</p>
                                    <p className="text-xs text-ink-500 tabular-nums">{fcfa(a.montantReverse)}</p>
                                </div>
                            </div>
                        ))}
                    </Carte>
                )}
                </div>
                </div>
            </Page>
        </GardeBoutique>
    );
};

export default Ventes;