import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { Send, Loader2, Clock, CheckCircle2, XCircle, ExternalLink } from 'lucide-react';
import { Page, Carte, Chargement, Pastille, Vide, Bouton, Champ, classeChamp, fcfa } from './ui';

// Demande de retrait — commerçant.
//
// Le circuit est semi-automatique : Jèko (le prestataire de paiement du
// site) ne propose aucune API de versement, donc le virement final est
// exécuté à la main par l'admin. Ce qui EST automatique et immédiat :
//   - la réservation des fonds (débit du solde dès la demande) ;
//   - la protection contre le double retrait (clé d'idempotence ci-dessous).
//
// CLÉ D'IDEMPOTENCE : générée une seule fois par intention de retrait, et
// réutilisée telle quelle si la requête échoue et qu'on retente (perte
// réseau, timeout...). Le serveur reconnaît la clé et renvoie la demande
// déjà créée au lieu d'en ouvrir une seconde. Une nouvelle clé n'est
// générée qu'après un succès, ou si le commerçant modifie le formulaire.
const nouvelleCle = () => (
    window.crypto?.randomUUID ? window.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
);

const STATUTS = {
    en_attente: { label: 'En attente', ton: 'warn', icon: Clock, desc: 'Fonds réservés. Virement bientôt.' },
    en_cours: { label: 'Virement en cours', ton: 'info', icon: Send, desc: 'Le virement est en cours.' },
    payee: { label: 'Payée', ton: 'ok', icon: CheckCircle2, desc: 'Argent envoyé.' },
    rejetee: { label: 'Rejetée', ton: 'rouge', icon: XCircle, desc: 'Fonds remis dans votre portefeuille.' },
};

const DemandeRetrait = () => {
    const { axios } = useAppContext();

    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [wallet, setWallet] = useState(null);
    const [demandes, setDemandes] = useState([]);
    const [operateurs, setOperateurs] = useState([]);

    const [formData, setFormData] = useState({ montant: '', operateur: '', numero: '', titulaire: '' });
    const cleIdempotenceRef = useRef(nouvelleCle());

    const demandeEnCours = useMemo(
        () => demandes.find((d) => ['en_attente', 'en_cours'].includes(d.statut)),
        [demandes]
    );

    const loadData = async () => {
        setLoading(true);
        try {
            const [walletRes, demandesRes, operateursRes] = await Promise.all([
                axios.get('/api/wallet/moi'),
                axios.get('/api/retraits/moi'),
                axios.get('/api/retraits/operateurs'),
            ]);
            if (walletRes.data.success) setWallet(walletRes.data.wallet);
            if (demandesRes.data.success) setDemandes(demandesRes.data.demandes);
            if (operateursRes.data.success) setOperateurs(operateursRes.data.operateurs);
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
        // [NOUVEAU] Éteint le badge "Retrait refusé" du menu — sans appel
        // explicite, rien ne marquait la nouvelle comme vue, même après
        // avoir ouvert cet écran (voir marquerRetraitsVus côté serveur).
        axios.post('/api/retraits/marquer-vus').catch(() => {});
    }, []);

    // Toute modification volontaire du formulaire = nouvelle intention de
    // retrait = nouvelle clé. On ne garde la même clé que pour rejouer
    // EXACTEMENT la même requête après un échec réseau.
    const majChamp = (champ, valeur) => {
        setFormData((f) => ({ ...f, [champ]: valeur }));
        cleIdempotenceRef.current = nouvelleCle();
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const montant = parseInt(formData.montant, 10);
        if (!montant || montant < 1000) { toast.error('Le montant minimum est de 1000 FCFA'); return; }
        if (wallet && montant > wallet.solde) { toast.error('Montant supérieur à votre solde'); return; }
        if (!formData.operateur) { toast.error('Choisissez un opérateur'); return; }
        const numeroPropre = formData.numero.replace(/\s/g, '');
        if (!/^\d{10}$/.test(numeroPropre)) { toast.error('Numéro invalide : 10 chiffres'); return; }

        setSubmitting(true);
        try {
            const { data } = await axios.post('/api/retraits', {
                montant,
                operateur: formData.operateur,
                numero: numeroPropre,
                titulaire: formData.titulaire.trim(),
                cleIdempotence: cleIdempotenceRef.current,
            });
            if (data.success) {
                toast.success(data.rejeu ? 'Cette demande était déjà enregistrée' : 'Demande envoyée');
                setFormData({ montant: '', operateur: '', numero: '', titulaire: '' });
                cleIdempotenceRef.current = nouvelleCle(); // succès -> prochaine demande, nouvelle clé
                loadData();
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            // Échec réseau : on NE régénère PAS la clé, pour que le prochain
            // clic rejoue la même demande plutôt que d'en créer une seconde.
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) return <Chargement />;

    return (
        <Page etroit titre="Retrait" retour="/commercant/portefeuille">
            <Carte className="px-4 py-3.5 mb-3 flex items-center justify-between">
                <span className="text-sm text-ink-500">Disponible</span>
                <span className="font-display text-xl font-semibold tabular-nums">{fcfa(wallet?.solde)}</span>
            </Carte>

            {demandeEnCours ? (
                (() => {
                    const s = STATUTS[demandeEnCours.statut];
                    const Icone = s.icon;
                    return (
                        <Carte className="p-5 mb-3 text-center">
                            <Icone size={26} className="mx-auto text-ink-400 mb-2" />
                            <p className="font-semibold tabular-nums">{fcfa(demandeEnCours.montant)}</p>
                            <div className="mt-1.5"><Pastille ton={s.ton}>{s.label}</Pastille></div>
                            <p className="text-[13px] text-ink-500 mt-2">{s.desc}</p>
                            <p className="text-xs text-ink-400 mt-1">Une demande à la fois.</p>
                        </Carte>
                    );
                })()
            ) : (
                <Carte className="p-4 mb-3">
                    <form onSubmit={handleSubmit} className="grid gap-3.5">
                        <Champ label="Montant" aide={`Min. 1 000 FCFA · max. ${fcfa(wallet?.solde)}`}>
                            <input
                                type="number" inputMode="numeric" min="1000" step="100" value={formData.montant}
                                onChange={(e) => majChamp('montant', e.target.value)}
                                className={classeChamp} placeholder="1000" required
                            />
                        </Champ>
                        <Champ label="Opérateur">
                            <select value={formData.operateur} onChange={(e) => majChamp('operateur', e.target.value)} className={classeChamp} required>
                                <option value="" disabled>Choisir…</option>
                                {operateurs.map((o) => <option key={o.code} value={o.code}>{o.libelle}</option>)}
                            </select>
                        </Champ>
                        <Champ label="Numéro Mobile Money" aide="10 chiffres, sans indicatif">
                            <input
                                type="tel" inputMode="numeric" value={formData.numero}
                                onChange={(e) => majChamp('numero', e.target.value)}
                                className={classeChamp} placeholder="07 12 34 56 78" required
                            />
                        </Champ>
                        <Champ label="Nom du titulaire (facultatif)">
                            <input
                                type="text" value={formData.titulaire}
                                onChange={(e) => majChamp('titulaire', e.target.value)}
                                className={classeChamp} placeholder="Nom sur le compte"
                            />
                        </Champ>
                        <Bouton type="submit" disabled={submitting}>
                            {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Demander le retrait
                        </Bouton>
                    </form>
                </Carte>
            )}

            <Carte className="overflow-hidden">
                <h2 className="px-4 pt-4 pb-2 text-sm font-semibold">Historique</h2>
                {demandes.length === 0 ? (
                    <Vide titre="Aucune demande" />
                ) : (
                    <ul className="divide-y divide-ink-100">
                        {demandes.map((d) => {
                            const s = STATUTS[d.statut] || STATUTS.en_attente;
                            return (
                                <li key={d._id} className="px-4 py-3 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium tabular-nums">{fcfa(d.montant)}</p>
                                        <p className="text-xs text-ink-400">{new Date(d.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · {d.numero}</p>
                                        {d.noteAdmin && <p className="text-xs text-ramses-700 mt-0.5">{d.noteAdmin}</p>}
                                    </div>
                                    <div className="text-right shrink-0">
                                        <Pastille ton={s.ton}>{s.label}</Pastille>
                                        {d.preuvePaiement && (
                                            <a href={d.preuvePaiement} target="_blank" rel="noreferrer" className="flex items-center gap-1 justify-end mt-1 text-xs !text-ramses-700">
                                                Preuve <ExternalLink size={11} />
                                            </a>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Carte>
        </Page>
    );
};

export default DemandeRetrait;