import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';
import { Edit, Loader2, Camera, Upload } from 'lucide-react';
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

                </Page>
            )}
        </GardeBoutique>
    );
};

export default Boutique;