import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { Image as ImageIcon, Plus, Trash2, Pencil, Loader2, Upload, Eye, EyeOff, ChevronUp, ChevronDown } from 'lucide-react';
import { Page, Carte, Chargement, GardeBoutique, Pastille, Vide, Bouton, Champ, Feuille, classeChamp } from './ui';

// Bannières de la vitrine : le commerçant annonce sa boutique aux clients.
// Elles s'affichent sur la page publique de sa boutique, à l'emplacement choisi.

const EMPLACEMENTS = [
    { cle: 'haut', libelle: 'En haut' },
    { cle: 'milieu', libelle: 'Au milieu' },
    { cle: 'bas', libelle: 'En bas' },
];

const libelleEmplacement = (cle) => EMPLACEMENTS.find((e) => e.cle === cle)?.libelle || cle;

const FORMULAIRE_VIDE = { titre: '', sousTitre: '', emplacement: 'haut', produitId: '' };

const Bannieres = () => {
    const { axios } = useAppContext();
    const ctx = useOutletContext();
    const { boutique } = ctx;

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
            toast.error('Ajoutez une image');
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

    // Ordre d'affichage à l'intérieur d'un emplacement (haut, milieu ou bas).
    const [deplacement, setDeplacement] = useState(false);
    const zone = (cle) => bannieres
        .filter((b) => (b.emplacement || 'haut') === cle)
        .sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || new Date(b.createdAt) - new Date(a.createdAt));

    const deplacer = async (b, sens) => {
        const liste = zone(b.emplacement || 'haut');
        const i = liste.findIndex((x) => x._id === b._id);
        const j = i + sens;
        if (j < 0 || j >= liste.length) return;
        [liste[i], liste[j]] = [liste[j], liste[i]];
        setDeplacement(true);
        try {
            // Toute la zone est renumérotée : d'anciennes bannières peuvent
            // partager le même numéro d'ordre.
            const reponses = await Promise.all(liste.map((x, ordre) => {
                const corps = new FormData();
                corps.append('ordre', String(ordre));
                return axios.patch(`/api/commercant/bannieres/${x._id}`, corps, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
            }));
            const echec = reponses.find((r) => !r.data.success);
            if (echec) toast.error(echec.data.message);
            else setBannieres((toutes) => toutes.map((x) => {
                const ordre = liste.findIndex((y) => y._id === x._id);
                return ordre === -1 ? x : { ...x, ordre };
            }));
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setDeplacement(false);
        }
    };

    const supprimer = async (b) => {
        if (!window.confirm('Supprimer cette bannière ?')) return;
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

    const limiteAtteinte = bannieres.length >= maximum;
    const suspendue = boutique?.statut === 'suspendue';

    return (
        <GardeBoutique ctx={ctx}>
            <Page
                titre="Bannières"
                retour="/commercant/dashboard"
                action={(
                    <Bouton onClick={ouvrirCreation} disabled={limiteAtteinte || suspendue} className="h-10">
                        <Plus size={16} /> Ajouter
                    </Bouton>
                )}
            >
                <p className="-mt-2 mb-4 text-[13px] text-ink-500">
                    Visibles sur la page de votre boutique · {bannieres.length}/{maximum}
                </p>

                {loading ? <Chargement /> : bannieres.length === 0 ? (
                    <Carte><Vide icone={ImageIcon} titre="Aucune bannière" texte="Ajoutez une image pour présenter votre boutique." /></Carte>
                ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                        {EMPLACEMENTS.flatMap((e) => zone(e.cle)).map((b) => {
                            const voisines = zone(b.emplacement || 'haut');
                            const rang = voisines.findIndex((x) => x._id === b._id);
                            return (
                            <Carte key={b._id} className={`overflow-hidden ${!b.actif ? 'opacity-70' : ''}`}>
                                <div className="relative aspect-[3/1] bg-ink-50">
                                    <img src={getPresetImageUrl(b.image, 'banner')} alt={b.titre || 'Bannière'} className="w-full h-full object-cover" loading="lazy" />
                                    {(b.titre || b.sousTitre) && (
                                        <div className="absolute inset-x-0 bottom-0 px-4 pb-3 pt-10 bg-gradient-to-t from-ink-900/75 to-transparent">
                                            {b.titre && <p className="text-white font-semibold text-sm leading-tight">{b.titre}</p>}
                                            {b.sousTitre && <p className="text-white/85 text-xs mt-0.5">{b.sousTitre}</p>}
                                        </div>
                                    )}
                                </div>
                                <div className="px-3 py-2 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                        <Pastille>{libelleEmplacement(b.emplacement)} · {rang + 1}</Pastille>
                                        <Pastille ton={b.actif ? 'ok' : 'gris'}>{b.actif ? 'Visible' : 'Masquée'}</Pastille>
                                    </div>
                                    <div className="flex items-center">
                                        <button onClick={() => basculerActif(b)} disabled={suspendue} aria-label={b.actif ? 'Masquer' : 'Afficher'} className="w-10 h-10 rounded-xl text-ink-500 hover:bg-ink-100 grid place-items-center disabled:opacity-40">
                                            {b.actif ? <EyeOff size={17} /> : <Eye size={17} />}
                                        </button>
                                        <button onClick={() => ouvrirEdition(b)} disabled={suspendue} aria-label="Modifier" className="w-10 h-10 rounded-xl text-ink-500 hover:bg-ink-100 grid place-items-center disabled:opacity-40">
                                            <Pencil size={17} />
                                        </button>
                                        <button onClick={() => supprimer(b)} disabled={suspendue || suppression === b._id} aria-label="Supprimer" className="w-10 h-10 rounded-xl text-ramses-600 hover:bg-ramses-50 grid place-items-center disabled:opacity-40">
                                            {suppression === b._id ? <Loader2 size={17} className="animate-spin" /> : <Trash2 size={17} />}
                                        </button>
                                    </div>
                                </div>
                                {voisines.length > 1 && (
                                    <div className="px-3 pb-2 flex items-center gap-2">
                                        <button onClick={() => deplacer(b, -1)} disabled={suspendue || deplacement || rang === 0} className="flex-1 h-10 rounded-xl border border-ink-200 text-sm text-ink-600 flex items-center justify-center gap-1 disabled:opacity-40">
                                            <ChevronUp size={16} /> Avant
                                        </button>
                                        <button onClick={() => deplacer(b, 1)} disabled={suspendue || deplacement || rang === voisines.length - 1} className="flex-1 h-10 rounded-xl border border-ink-200 text-sm text-ink-600 flex items-center justify-center gap-1 disabled:opacity-40">
                                            <ChevronDown size={16} /> Après
                                        </button>
                                    </div>
                                )}
                            </Carte>
                            );
                        })}
                    </div>
                )}

                {edition && (
                    <Feuille
                        titre={edition === 'nouvelle' ? 'Nouvelle bannière' : 'Modifier la bannière'}
                        onClose={fermer}
                        pied={(
                            <div className="flex gap-2">
                                <Bouton variante="doux" onClick={fermer}>Annuler</Bouton>
                                <Bouton onClick={enregistrer} disabled={envoi} className="flex-1">
                                    {envoi && <Loader2 size={16} className="animate-spin" />} Enregistrer
                                </Bouton>
                            </div>
                        )}
                    >
                        <form onSubmit={enregistrer} className="grid gap-3.5">
                            <label className="block relative aspect-[3/1] rounded-xl border-2 border-dashed border-ink-200 bg-ink-50 overflow-hidden cursor-pointer hover:border-ramses-400 transition">
                                {(apercu || (edition !== 'nouvelle' && edition.image)) ? (
                                    <img src={apercu || getPresetImageUrl(edition.image, 'banner')} alt="Aperçu" className="w-full h-full object-cover" />
                                ) : (
                                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-ink-400">
                                        <Upload size={20} /><span className="text-xs">Choisir une image (3:1)</span>
                                    </span>
                                )}
                                <input type="file" accept="image/*" onChange={choisirImage} className="hidden" />
                            </label>
                            <Champ label="Titre (facultatif)">
                                <input type="text" maxLength={80} value={form.titre} onChange={(e) => setForm((f) => ({ ...f, titre: e.target.value }))} placeholder="Nouvelle collection" className={classeChamp} />
                            </Champ>
                            <Champ label="Sous-titre (facultatif)">
                                <input type="text" maxLength={160} value={form.sousTitre} onChange={(e) => setForm((f) => ({ ...f, sousTitre: e.target.value }))} className={classeChamp} />
                            </Champ>
                            <Champ label="Emplacement">
                                <div className="grid grid-cols-3 gap-2">
                                    {EMPLACEMENTS.map((e) => (
                                        <button type="button" key={e.cle} onClick={() => setForm((f) => ({ ...f, emplacement: e.cle }))}
                                            className={`h-11 rounded-xl text-sm font-medium border transition ${form.emplacement === e.cle ? 'bg-ramses-600 border-ramses-600 text-white' : 'bg-white border-ink-200 text-ink-600'}`}>
                                            {e.libelle}
                                        </button>
                                    ))}
                                </div>
                            </Champ>
                            <Champ label="Mène vers un article (facultatif)">
                                <select value={form.produitId} onChange={(e) => setForm((f) => ({ ...f, produitId: e.target.value }))} className={classeChamp}>
                                    <option value="">Aucun</option>
                                    {produits.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                                </select>
                            </Champ>
                        </form>
                    </Feuille>
                )}
            </Page>
        </GardeBoutique>
    );
};

export default Bannieres;