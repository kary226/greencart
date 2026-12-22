import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import BoutiqueIndisponible from './BoutiqueIndisponible';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { Image as ImageIcon, Plus, Trash2, Pencil, Loader2, X, Save, Upload, Eye, EyeOff } from 'lucide-react';

// Bannières de la vitrine : le commerçant annonce sa boutique aux clients.
// Elles s'affichent sur la page publique de sa boutique, à l'emplacement choisi.

const EMPLACEMENTS = [
    { cle: 'haut', libelle: 'En haut', aide: 'Juste sous le nom de la boutique — la plus visible.' },
    { cle: 'milieu', libelle: 'Au milieu', aide: 'Entre deux rangées d\'articles.' },
    { cle: 'bas', libelle: 'En bas', aide: 'Après le dernier article.' },
];

const libelleEmplacement = (cle) => EMPLACEMENTS.find((e) => e.cle === cle)?.libelle || cle;

const FORMULAIRE_VIDE = { titre: '', sousTitre: '', emplacement: 'haut', produitId: '' };

const Bannieres = () => {
    const { axios } = useAppContext();
    const { boutique, boutiqueEnCours, erreurBoutique, rechargerBoutique } = useOutletContext();

    const [loading, setLoading] = useState(true);
    const [bannieres, setBannieres] = useState([]);
    const [maximum, setMaximum] = useState(6);
    const [produits, setProduits] = useState([]);

    // Formulaire : null = fermé, 'nouvelle' = création, sinon l'objet édité.
    const [edition, setEdition] = useState(null);
    const [form, setForm] = useState(FORMULAIRE_VIDE);
    const [fichier, setFichier] = useState(null);
    const [apercu, setApercu] = useState(null);
    const [envoi, setEnvoi] = useState(false);
    const [suppression, setSuppression] = useState(null);

    const charger = useCallback(async () => {
        if (!boutique) { setLoading(false); return; }
        setLoading(true);
        try {
            const [bannieresRes, produitsRes] = await Promise.all([
                axios.get('/api/commercant/bannieres'),
                axios.get(`/api/product/list?limit=100&boutiqueId=${boutique._id}`),
            ]);
            if (bannieresRes.data.success) {
                setBannieres(bannieresRes.data.bannieres || []);
                setMaximum(bannieresRes.data.maximum || 6);
            }
            if (produitsRes.data.success) setProduits(produitsRes.data.products || []);
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    }, [axios, boutique]);

    useEffect(() => { charger(); }, [charger]);

    const ouvrirCreation = () => {
        setEdition('nouvelle');
        setForm(FORMULAIRE_VIDE);
        setFichier(null);
        setApercu(null);
    };

    const ouvrirEdition = (b) => {
        setEdition(b);
        setForm({
            titre: b.titre || '',
            sousTitre: b.sousTitre || '',
            emplacement: b.emplacement || 'haut',
            produitId: b.produitId || '',
        });
        setFichier(null);
        setApercu(null);
    };

    const fermer = () => {
        if (apercu) URL.revokeObjectURL(apercu);
        setEdition(null);
        setFichier(null);
        setApercu(null);
    };

    const choisirImage = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (apercu) URL.revokeObjectURL(apercu);
        setFichier(f);
        setApercu(URL.createObjectURL(f));
    };

    const enregistrer = async (e) => {
        e.preventDefault();
        const creation = edition === 'nouvelle';
        if (creation && !fichier) {
            toast.error('Ajoutez une image pour la bannière');
            return;
        }

        setEnvoi(true);
        try {
            const corps = new FormData();
            corps.append('titre', form.titre);
            corps.append('sousTitre', form.sousTitre);
            corps.append('emplacement', form.emplacement);
            corps.append('produitId', form.produitId);
            if (fichier) corps.append('image', fichier);

            const entetes = { headers: { 'Content-Type': 'multipart/form-data' } };
            const { data } = creation
                ? await axios.post('/api/commercant/bannieres', corps, entetes)
                : await axios.patch(`/api/commercant/bannieres/${edition._id}`, corps, entetes);

            if (data.success) {
                toast.success(data.message);
                fermer();
                charger();
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setEnvoi(false);
        }
    };

    const basculerActif = async (b) => {
        try {
            const corps = new FormData();
            corps.append('actif', String(!b.actif));
            const { data } = await axios.patch(`/api/commercant/bannieres/${b._id}`, corps, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            if (data.success) {
                toast.success(b.actif ? 'Bannière masquée' : 'Bannière affichée');
                charger();
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        }
    };

    const supprimer = async (b) => {
        if (!window.confirm('Supprimer cette bannière ? Elle disparaîtra de votre vitrine.')) return;
        setSuppression(b._id);
        try {
            const { data } = await axios.delete(`/api/commercant/bannieres/${b._id}`);
            if (data.success) {
                toast.success(data.message);
                charger();
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setSuppression(null);
        }
    };

    if (loading || boutiqueEnCours) {
        return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-ramses-600" size={28} /></div>;
    }

    if (!boutique) {
        return (
            <div className="py-16 px-4">
                <BoutiqueIndisponible erreur={erreurBoutique} onRetry={rechargerBoutique} />
            </div>
        );
    }

    const limiteAtteinte = bannieres.length >= maximum;
    const suspendue = boutique.statut === 'suspendue';

    return (
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
            <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                    <h1 className="font-display text-2xl font-semibold text-ink-900">Bannières</h1>
                    <p className="text-sm text-ink-500 mt-1">
                        Présentez votre boutique aux clients : nouveautés, promotions en magasin, horaires…
                        Elles s'affichent sur la page de votre boutique.
                    </p>
                </div>
                <button
                    onClick={ouvrirCreation}
                    disabled={limiteAtteinte || suspendue}
                    className="shrink-0 flex items-center gap-2 bg-ramses-600 text-white px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-ramses-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <Plus size={16} /> Ajouter
                </button>
            </div>
            <p className="text-xs text-ink-400 mb-6">
                {bannieres.length} / {maximum} bannières
                {limiteAtteinte && ' — supprimez-en une pour en ajouter une nouvelle'}
            </p>

            {suspendue && (
                <div className="mb-6 bg-ramses-50 border border-ramses-200 rounded-2xl p-4 text-sm text-ramses-700">
                    Votre boutique est suspendue : vous ne pouvez pas modifier vos bannières pour le moment.
                </div>
            )}

            {bannieres.length === 0 ? (
                <div className="bg-white rounded-2xl border border-ink-200 p-14 text-center">
                    <ImageIcon className="mx-auto text-ink-300 mb-3" size={40} />
                    <h3 className="text-base font-medium text-ink-800">Aucune bannière</h3>
                    <p className="text-sm text-ink-400 mt-1">
                        Ajoutez une première bannière pour présenter votre boutique.
                    </p>
                </div>
            ) : (
                <div className="grid gap-4">
                    {bannieres.map((b) => (
                        <div
                            key={b._id}
                            className={`bg-white rounded-2xl border border-ink-200 overflow-hidden ${!b.actif ? 'opacity-70' : ''}`}
                        >
                            <div className="relative aspect-[3/1] bg-ink-50">
                                <img
                                    src={getPresetImageUrl(b.image, 'banner')}
                                    alt={b.titre || 'Bannière'}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                />
                                {(b.titre || b.sousTitre) && (
                                    <div className="absolute inset-x-0 bottom-0 px-4 pb-3 pt-10 bg-gradient-to-t from-ink-900/75 to-transparent">
                                        {b.titre && <p className="text-white font-bold text-sm sm:text-base leading-tight">{b.titre}</p>}
                                        {b.sousTitre && <p className="text-white/85 text-xs mt-0.5">{b.sousTitre}</p>}
                                    </div>
                                )}
                            </div>
                            <div className="px-4 py-3 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 flex-wrap min-w-0">
                                    <span className="text-xs font-medium text-ink-700 bg-ink-50 border border-ink-200 rounded-full px-2.5 py-1">
                                        {libelleEmplacement(b.emplacement)}
                                    </span>
                                    <span className={`text-xs font-medium rounded-full px-2.5 py-1 ${
                                        b.actif ? 'bg-ok-50 text-ok-500' : 'bg-ink-100 text-ink-500'
                                    }`}>
                                        {b.actif ? 'Visible' : 'Masquée'}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    <button
                                        onClick={() => basculerActif(b)}
                                        disabled={suspendue}
                                        title={b.actif ? 'Masquer' : 'Afficher'}
                                        className="p-2 rounded-lg text-ink-500 hover:bg-ink-100 transition disabled:opacity-40"
                                    >
                                        {b.actif ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                    <button
                                        onClick={() => ouvrirEdition(b)}
                                        disabled={suspendue}
                                        title="Modifier"
                                        className="p-2 rounded-lg text-ink-500 hover:bg-ink-100 transition disabled:opacity-40"
                                    >
                                        <Pencil size={16} />
                                    </button>
                                    <button
                                        onClick={() => supprimer(b)}
                                        disabled={suspendue || suppression === b._id}
                                        title="Supprimer"
                                        className="p-2 rounded-lg text-ramses-600 hover:bg-ramses-50 transition disabled:opacity-40"
                                    >
                                        {suppression === b._id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {edition && (
                <div className="fixed inset-0 bg-black/40 flex items-center justify-center px-4 z-50">
                    <form onSubmit={enregistrer} className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col">
                        <div className="p-5 border-b border-ink-100 flex items-center justify-between">
                            <h3 className="font-semibold text-ink-900">
                                {edition === 'nouvelle' ? 'Nouvelle bannière' : 'Modifier la bannière'}
                            </h3>
                            <button type="button" onClick={fermer} className="p-1.5 rounded-lg text-ink-400 hover:bg-ink-100 transition" aria-label="Fermer">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-ink-700 mb-1.5">Image</label>
                                <label className="block relative aspect-[3/1] rounded-xl border-2 border-dashed border-ink-200 bg-ink-50 overflow-hidden cursor-pointer hover:border-ramses-400 transition">
                                    {(apercu || (edition !== 'nouvelle' && edition.image)) ? (
                                        <img
                                            src={apercu || getPresetImageUrl(edition.image, 'banner')}
                                            alt="Aperçu"
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-ink-400">
                                            <Upload size={22} />
                                            <span className="text-xs">Choisir une image</span>
                                        </span>
                                    )}
                                    <input type="file" accept="image/*" onChange={choisirImage} className="hidden" />
                                </label>
                                <p className="text-[11px] text-ink-400 mt-1.5">
                                    Format conseillé : large (3 fois plus large que haut), par exemple 1500 × 500.
                                </p>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-ink-700 mb-1">Titre <span className="text-ink-400 font-normal">(facultatif)</span></label>
                                <input
                                    type="text" maxLength={80} value={form.titre}
                                    onChange={(e) => setForm((f) => ({ ...f, titre: e.target.value }))}
                                    placeholder="Ex : Nouvelle collection"
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 text-sm outline-none focus:border-ramses-500 focus:ring-1 focus:ring-ramses-500"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-ink-700 mb-1">Sous-titre <span className="text-ink-400 font-normal">(facultatif)</span></label>
                                <input
                                    type="text" maxLength={160} value={form.sousTitre}
                                    onChange={(e) => setForm((f) => ({ ...f, sousTitre: e.target.value }))}
                                    placeholder="Ex : À découvrir dès maintenant"
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 text-sm outline-none focus:border-ramses-500 focus:ring-1 focus:ring-ramses-500"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-ink-700 mb-1.5">Emplacement</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {EMPLACEMENTS.map((e) => (
                                        <button
                                            type="button" key={e.cle}
                                            onClick={() => setForm((f) => ({ ...f, emplacement: e.cle }))}
                                            className={`px-3 py-2.5 rounded-xl text-sm font-medium border transition ${
                                                form.emplacement === e.cle
                                                    ? 'bg-ramses-600 border-ramses-600 text-white'
                                                    : 'bg-white border-ink-200 text-ink-600 hover:border-ramses-400'
                                            }`}
                                        >
                                            {e.libelle}
                                        </button>
                                    ))}
                                </div>
                                <p className="text-[11px] text-ink-400 mt-1.5">
                                    {EMPLACEMENTS.find((e) => e.cle === form.emplacement)?.aide}
                                </p>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-ink-700 mb-1">
                                    Mène vers un article <span className="text-ink-400 font-normal">(facultatif)</span>
                                </label>
                                <select
                                    value={form.produitId}
                                    onChange={(e) => setForm((f) => ({ ...f, produitId: e.target.value }))}
                                    className="w-full px-3 py-2.5 rounded-xl border border-ink-200 text-sm outline-none focus:border-ramses-500 focus:ring-1 focus:ring-ramses-500"
                                >
                                    <option value="">Aucun — bannière d'information</option>
                                    {produits.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                                </select>
                            </div>
                        </div>

                        <div className="p-5 border-t border-ink-100 flex gap-2">
                            <button
                                type="submit" disabled={envoi}
                                className="flex-1 flex items-center justify-center gap-2 bg-ramses-600 text-white px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-ramses-700 transition disabled:opacity-50"
                            >
                                {envoi ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer
                            </button>
                            <button
                                type="button" onClick={fermer}
                                className="px-4 py-2.5 rounded-xl text-sm font-medium bg-ink-100 text-ink-600 hover:bg-ink-200 transition"
                            >
                                Annuler
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default Bannieres;