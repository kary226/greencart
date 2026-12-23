import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { Edit, Loader2, Camera, Upload, ChevronDown } from 'lucide-react';
import { Page, Carte, GardeBoutique, Pastille, Bouton, Champ, classeChamp } from './ui';

const Boutique = () => {
    const { axios } = useAppContext();
    const ctx = useOutletContext();
    const { boutique, setBoutique } = ctx;

    const [editing, setEditing] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [nom, setNom] = useState(boutique?.nom || '');
    const [description, setDescription] = useState(boutique?.description || '');
    const [logoFile, setLogoFile] = useState(null);
    const [logoPreview, setLogoPreview] = useState(null);

    // Zones de livraison
    const [cities, setCities] = useState([]);
    const [communesByCity, setCommunesByCity] = useState({});
    const [openCity, setOpenCity] = useState(null);
    const [zones, setZones] = useState([]); // [{ cityId, communeId }]
    const [savingZones, setSavingZones] = useState(false);

    useEffect(() => {
        const loadCities = async () => {
            try {
                const { data } = await axios.get('/api/location/cities');
                if (data.success) setCities(data.cities || []);
            } catch (error) { console.error('Erreur chargement villes:', error); }
        };
        loadCities();
    }, [axios]);

    useEffect(() => {
        if (boutique?.zonesLivraison) {
            setZones(boutique.zonesLivraison.map((z) => ({
                cityId: z.cityId?._id || z.cityId,
                communeId: z.communeId?._id || z.communeId || null,
            })));
        }
    }, [boutique]);

    const loadCommunes = async (cityId) => {
        if (communesByCity[cityId]) return;
        try {
            const { data } = await axios.get(`/api/location/communes/${cityId}`);
            if (data.success) setCommunesByCity((prev) => ({ ...prev, [cityId]: data.communes || [] }));
        } catch (error) { console.error('Erreur chargement communes:', error); }
    };

    const toggleCityOpen = (cityId) => {
        setOpenCity((prev) => (prev === cityId ? null : cityId));
        loadCommunes(cityId);
    };

    const isWholeCitySelected = (cityId) => zones.some((z) => z.cityId === cityId && !z.communeId);
    const isCommuneSelected = (cityId, communeId) => zones.some((z) => z.cityId === cityId && z.communeId === communeId);

    const toggleWholeCity = (cityId) => {
        setZones((prev) => {
            if (isWholeCitySelected(cityId)) return prev.filter((z) => z.cityId !== cityId);
            // Sélectionner toute la ville remplace les communes déjà cochées pour cette ville
            return [...prev.filter((z) => z.cityId !== cityId), { cityId, communeId: null }];
        });
    };

    const toggleCommune = (cityId, communeId) => {
        setZones((prev) => {
            if (isWholeCitySelected(cityId)) return prev; // "toute la ville" prime
            if (isCommuneSelected(cityId, communeId)) return prev.filter((z) => !(z.cityId === cityId && z.communeId === communeId));
            return [...prev, { cityId, communeId }];
        });
    };

    const saveZones = async () => {
        setSavingZones(true);
        try {
            const { data } = await axios.patch('/api/boutiques/moi/zones-livraison', { zones });
            if (data.success) {
                toast.success('Zones enregistrées');
                setBoutique(data.boutique);
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setSavingZones(false);
        }
    };

    const zonesCount = zones.length;

    const startEditing = () => {
        setNom(boutique.nom || '');
        setDescription(boutique.description || '');
        setLogoFile(null);
        setLogoPreview(null);
        setEditing(true);
    };

    const handleLogoChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            setLogoFile(file);
            setLogoPreview(URL.createObjectURL(file));
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append('nom', nom);
            formData.append('description', description);
            if (logoFile) formData.append('logo', logoFile);

            const { data } = await axios.patch('/api/boutiques/moi', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });

            if (data.success) {
                toast.success('Boutique mise à jour');
                setBoutique(data.boutique);
                setEditing(false);
                setLogoFile(null);
                setLogoPreview(null);
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message);
        } finally {
            setUploading(false);
        }
    };

    return (
        <GardeBoutique ctx={ctx}>
            {boutique && (
                <Page
                    etroit titre="Ma boutique" retour="/commercant/dashboard"
                    action={!editing && <Bouton variante="contour" className="h-10" onClick={startEditing}><Edit size={15} /> Modifier</Bouton>}
                >
                    <Carte className="p-4 mb-3">
                        <div className="flex items-center gap-4 mb-4">
                            <div className="relative shrink-0">
                                <div className="w-16 h-16 rounded-2xl bg-ink-50 grid place-items-center overflow-hidden">
                                    {(logoPreview || boutique.logo)
                                        ? <img src={logoPreview || boutique.logo} alt="Logo" className="w-full h-full object-cover" />
                                        : <Camera size={22} className="text-ink-400" />}
                                </div>
                                {editing && (
                                    <label className="absolute -bottom-1.5 -right-1.5 bg-ramses-600 text-white w-8 h-8 grid place-items-center rounded-full cursor-pointer shadow">
                                        <Upload size={14} />
                                        <input type="file" accept="image/*" onChange={handleLogoChange} className="hidden" />
                                    </label>
                                )}
                            </div>
                            <div className="min-w-0">
                                <p className="font-display text-lg font-semibold truncate">{boutique.nom}</p>
                                <Pastille ton={boutique.statut === 'active' ? 'ok' : 'rouge'}>{boutique.statut === 'active' ? 'Active' : 'Suspendue'}</Pastille>
                            </div>
                        </div>

                        <form onSubmit={handleSubmit} className="grid gap-3.5">
                            <Champ label="Nom">
                                <input type="text" value={editing ? nom : boutique.nom} onChange={(e) => setNom(e.target.value)} disabled={!editing} className={`${classeChamp} disabled:bg-ink-50 disabled:text-ink-600`} required />
                            </Champ>
                            <Champ label="Description">
                                <textarea
                                    value={editing ? description : (boutique.description || '')}
                                    onChange={(e) => setDescription(e.target.value)} disabled={!editing} rows={3}
                                    placeholder={editing ? 'Présentez votre boutique' : 'Aucune description'}
                                    className={`${classeChamp} h-auto py-3 resize-none disabled:bg-ink-50 disabled:text-ink-600`}
                                />
                            </Champ>
                            {editing && (
                                <div className="flex gap-2">
                                    <Bouton variante="doux" type="button" onClick={() => setEditing(false)}>Annuler</Bouton>
                                    <Bouton type="submit" disabled={uploading} className="flex-1">
                                        {uploading && <Loader2 size={16} className="animate-spin" />} Enregistrer
                                    </Bouton>
                                </div>
                            )}
                        </form>
                    </Carte>

                    <Carte className="overflow-hidden">
                        <div className="px-4 pt-4 pb-2 flex items-center justify-between">
                            <h2 className="text-sm font-semibold">Zones de livraison</h2>
                            {zonesCount > 0 && <Pastille ton="rouge">{zonesCount}</Pastille>}
                        </div>
                        <div className="max-h-72 overflow-y-auto divide-y divide-ink-100">
                            {cities.length === 0 ? (
                                <p className="text-[13px] text-ink-400 px-4 py-4">Aucune ville disponible.</p>
                            ) : cities.map((city) => (
                                <div key={city._id} className="px-4 py-1.5">
                                    <div className="flex items-center gap-3">
                                        <input type="checkbox" checked={isWholeCitySelected(city._id)} onChange={() => toggleWholeCity(city._id)} className="w-4 h-4 rounded accent-ramses-600" aria-label={`Toute la ville : ${city.name}`} />
                                        <button type="button" onClick={() => toggleCityOpen(city._id)} className="flex-1 flex items-center justify-between text-left py-2.5">
                                            <span className="text-sm">{city.name}</span>
                                            <ChevronDown size={16} className={`text-ink-400 transition-transform ${openCity === city._id ? 'rotate-180' : ''}`} />
                                        </button>
                                    </div>
                                    {openCity === city._id && (
                                        <div className="pl-7 pb-2 flex flex-wrap gap-2">
                                            {(communesByCity[city._id] || []).length === 0 ? (
                                                <p className="text-xs text-ink-400 py-1">Chargement…</p>
                                            ) : communesByCity[city._id].map((commune) => (
                                                <button type="button" key={commune._id} onClick={() => toggleCommune(city._id, commune._id)} disabled={isWholeCitySelected(city._id)}
                                                    className={`h-8 px-3 rounded-full text-xs font-medium border transition disabled:opacity-40 ${isCommuneSelected(city._id, commune._id) ? 'bg-ramses-600 border-ramses-600 text-white' : 'bg-white border-ink-200 text-ink-600'}`}>
                                                    {commune.name}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                        <div className="p-4 border-t border-ink-100">
                            <Bouton onClick={saveZones} disabled={savingZones} className="w-full">
                                {savingZones && <Loader2 size={16} className="animate-spin" />} Enregistrer les zones
                            </Bouton>
                        </div>
                    </Carte>
                </Page>
            )}
        </GardeBoutique>
    );
};

export default Boutique;