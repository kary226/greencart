import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { getPresetImageUrl } from '../../utils/cloudinaryImage';
import { Plus, Pencil, Trash2, Loader2, Upload, Tags, Check, Search } from 'lucide-react';
import { Page, Carte, Chargement, GardeBoutique, Vide, Bouton, Champ, Feuille, classeChamp } from './ui';

// Catégories de la boutique : le commerçant crée les siennes (Soie, Coton…),
// leur met une photo et y range ses articles. Les clients les voient en cercles
// sur la page de la boutique.

const Rayons = () => {
    const { axios } = useAppContext();
    const ctx = useOutletContext();
    const { boutique } = ctx;

    const [loading, setLoading] = useState(true);
    const [rayons, setRayons] = useState([]);
    const [produits, setProduits] = useState([]);
    const [maximum, setMaximum] = useState(20);

    // Création / édition : null | 'nouveau' | objet rayon
    const [edition, setEdition] = useState(null);
    const [nom, setNom] = useState('');
    const [fichier, setFichier] = useState(null);
    const [apercu, setApercu] = useState(null);
    const [envoi, setEnvoi] = useState(false);

    // Rangement : null | rayon
    const [rangement, setRangement] = useState(null);
    const [coches, setCoches] = useState(new Set());
    const [recherche, setRecherche] = useState('');
    const [rangementEnCours, setRangementEnCours] = useState(false);

    const charger = useCallback(async () => {
        if (!boutique) { setLoading(false); return; }
        try {
            const { data } = await axios.get('/api/commercant/rayons');
            if (data.success) {
                setRayons(data.rayons || []);
                setProduits(data.produits || []);
                setMaximum(data.maximum || 20);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setLoading(false);
        }
    }, [axios, boutique]);

    useEffect(() => { charger(); }, [charger]);

    const compte = useMemo(() => {
        const m = new Map();
        produits.forEach((p) => { if (p.rayonId) m.set(String(p.rayonId), (m.get(String(p.rayonId)) || 0) + 1); });
        return m;
    }, [produits]);
    const nomRayon = useMemo(() => new Map(rayons.map((r) => [String(r._id), r.nom])), [rayons]);

    const ouvrir = (r) => {
        setEdition(r);
        setNom(r === 'nouveau' ? '' : r.nom);
        setFichier(null);
        setApercu(null);
    };
    const fermer = () => { if (apercu) URL.revokeObjectURL(apercu); setEdition(null); setFichier(null); setApercu(null); };
    const choisirImage = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (apercu) URL.revokeObjectURL(apercu);
        setFichier(f);
        setApercu(URL.createObjectURL(f));
    };

    const enregistrer = async (e) => {
        e?.preventDefault();
        if (!nom.trim()) { toast.error('Donnez un nom'); return; }
        setEnvoi(true);
        try {
            const corps = new FormData();
            corps.append('nom', nom.trim());
            if (fichier) corps.append('image', fichier);
            const entetes = { headers: { 'Content-Type': 'multipart/form-data' } };
            const { data } = edition === 'nouveau'
                ? await axios.post('/api/commercant/rayons', corps, entetes)
                : await axios.patch(`/api/commercant/rayons/${edition._id}`, corps, entetes);
            if (data.success) { toast.success(data.message); fermer(); charger(); } else toast.error(data.message);
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setEnvoi(false);
        }
    };

    const supprimer = async (r) => {
        if (!window.confirm(`Supprimer « ${r.nom} » ? Les articles restent en vente.`)) return;
        try {
            const { data } = await axios.delete(`/api/commercant/rayons/${r._id}`);
            if (data.success) { toast.success(data.message); charger(); } else toast.error(data.message);
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        }
    };

    const ouvrirRangement = (r) => {
        setRangement(r);
        setRecherche('');
        setCoches(new Set(produits.filter((p) => String(p.rayonId) === String(r._id)).map((p) => String(p._id))));
    };
    const basculer = (id) => setCoches((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

    const enregistrerRangement = async () => {
        setRangementEnCours(true);
        try {
            const { data } = await axios.put(`/api/commercant/rayons/${rangement._id}/articles`, { produitIds: [...coches] });
            if (data.success) { toast.success(data.message); setRangement(null); charger(); } else toast.error(data.message);
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setRangementEnCours(false);
        }
    };

    const visibles = produits.filter((p) => p.name.toLowerCase().includes(recherche.trim().toLowerCase()));
    const suspendue = boutique?.statut === 'suspendue';

    return (
        <GardeBoutique ctx={ctx}>
            <Page
                titre="Catégories" retour="/commercant/dashboard"
                action={<Bouton className="h-10" onClick={() => ouvrir('nouveau')} disabled={suspendue || rayons.length >= maximum}><Plus size={16} /> Créer</Bouton>}
            >
                <p className="-mt-2 mb-4 text-[13px] text-ink-500">Vos clients les voient sur la page de votre boutique.</p>

                {loading ? <Chargement /> : rayons.length === 0 ? (
                    <Carte><Vide icone={Tags} titre="Aucune catégorie" texte="Ex. Soie, Coton, Chaussures." /></Carte>
                ) : (
                    <Carte className="divide-y divide-ink-100 overflow-hidden">
                        {rayons.map((r) => (
                            <div key={r._id} className="px-4 py-3 flex items-center gap-3">
                                <span className="w-12 h-12 rounded-full bg-ink-50 border border-ink-200 overflow-hidden shrink-0 grid place-items-center text-ink-400 font-semibold">
                                    {r.image ? <img src={getPresetImageUrl(r.image, 'categoryIcon')} alt="" className="w-full h-full object-cover" /> : r.nom[0]?.toUpperCase()}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium truncate">{r.nom}</p>
                                    <p className="text-xs text-ink-400">{compte.get(String(r._id)) || 0} article{(compte.get(String(r._id)) || 0) > 1 ? 's' : ''}</p>
                                </div>
                                <Bouton variante="contour" className="h-9 px-3" onClick={() => ouvrirRangement(r)} disabled={suspendue}>Ranger</Bouton>
                                <button onClick={() => ouvrir(r)} disabled={suspendue} aria-label="Modifier" className="w-9 h-9 rounded-xl text-ink-500 hover:bg-ink-100 grid place-items-center disabled:opacity-40"><Pencil size={16} /></button>
                                <button onClick={() => supprimer(r)} disabled={suspendue} aria-label="Supprimer" className="w-9 h-9 rounded-xl text-ramses-600 hover:bg-ramses-50 grid place-items-center disabled:opacity-40"><Trash2 size={16} /></button>
                            </div>
                        ))}
                    </Carte>
                )}

                {edition && (
                    <Feuille
                        titre={edition === 'nouveau' ? 'Nouvelle catégorie' : 'Modifier'} onClose={fermer}
                        pied={(
                            <div className="flex gap-2">
                                <Bouton variante="doux" onClick={fermer}>Annuler</Bouton>
                                <Bouton className="flex-1" onClick={enregistrer} disabled={envoi}>{envoi && <Loader2 size={16} className="animate-spin" />} Enregistrer</Bouton>
                            </div>
                        )}
                    >
                        <form onSubmit={enregistrer} className="grid gap-4">
                            <label className="mx-auto relative w-28 h-28 rounded-full border-2 border-dashed border-ink-200 bg-ink-50 overflow-hidden cursor-pointer hover:border-ramses-400 transition grid place-items-center">
                                {(apercu || (edition !== 'nouveau' && edition.image)) ? (
                                    <img src={apercu || getPresetImageUrl(edition.image, 'categoryIcon')} alt="" className="w-full h-full object-cover" />
                                ) : (
                                    <span className="flex flex-col items-center gap-1 text-ink-400"><Upload size={20} /><span className="text-xs">Photo</span></span>
                                )}
                                <input type="file" accept="image/*" onChange={choisirImage} className="hidden" />
                            </label>
                            <Champ label="Nom">
                                <input type="text" maxLength={40} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Vêtements en soie" className={classeChamp} autoFocus />
                            </Champ>
                        </form>
                    </Feuille>
                )}

                {rangement && (
                    <Feuille
                        titre={`Ranger dans « ${rangement.nom} »`} sousTitre={`${coches.size} sélectionné${coches.size > 1 ? 's' : ''}`}
                        onClose={() => setRangement(null)}
                        pied={(
                            <div className="flex gap-2">
                                <Bouton variante="doux" onClick={() => setRangement(null)}>Annuler</Bouton>
                                <Bouton className="flex-1" onClick={enregistrerRangement} disabled={rangementEnCours}>{rangementEnCours && <Loader2 size={16} className="animate-spin" />} Enregistrer</Bouton>
                            </div>
                        )}
                    >
                        <div className="relative mb-2">
                            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
                            <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher" className={`${classeChamp} pl-10`} />
                        </div>
                        {visibles.length === 0 ? <p className="text-[13px] text-ink-400 py-6 text-center">Aucun article.</p> : (
                            <ul className="divide-y divide-ink-100">
                                {visibles.map((p) => {
                                    const id = String(p._id);
                                    const actuel = p.rayonId && String(p.rayonId) !== String(rangement._id) ? nomRayon.get(String(p.rayonId)) : null;
                                    const coche = coches.has(id);
                                    return (
                                        <li key={id}>
                                            <button type="button" onClick={() => basculer(id)} className="w-full flex items-center gap-3 py-2.5 text-left">
                                                <span className="w-11 h-11 rounded-lg bg-ink-50 overflow-hidden shrink-0">
                                                    {p.image && <img src={getPresetImageUrl(p.image, 'thumbnail')} alt="" className="w-full h-full object-cover" loading="lazy" />}
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className="block text-sm truncate">{p.name}</span>
                                                    {actuel && <span className="block text-xs text-ink-400 truncate">Dans « {actuel} »</span>}
                                                </span>
                                                <span className={`w-6 h-6 rounded-full grid place-items-center border transition ${coche ? 'bg-ramses-600 border-ramses-600 text-white' : 'border-ink-300'}`}>
                                                    {coche && <Check size={14} />}
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Feuille>
                )}
            </Page>
        </GardeBoutique>
    );
};

export default Rayons;